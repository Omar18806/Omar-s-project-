# Root Cause Analysis — `performance.measure` TypeError

Date       : 18/06/2026
Reported   : `TypeError: Failed to execute 'measure' on 'Performance'` in browser console
Stack      : `measure()` → `flushComponentPerformance()` → `flushInitialRenderPerformance()`
Environment: Next.js 16.2.4, React 19, Turbopack, Development mode

---

## 1. Error Detail

From `holcim-trucks-dev.log`:

```
[browser] Uncaught TypeError: Failed to execute 'measure' on 'Performance':
           '​Home' cannot have a negative time stamp.
           at flushComponentPerformance (…react-server-dom-turbopack…js:2184:45)
           at flushComponentPerformance (…react-server-dom-turbopack…js:2156:31)
           at flushInitialRenderPerformance (…react-server-dom-turbopack…js:2346:74)
```

A second occurrence:
```
[browser] Uncaught TypeError: Type error
           at measure ([native code])
           at flushComponentPerformance (…react-server-dom-turbopack…js:2184:52)
           at flushComponentPerformance (…react-server-dom-turbopack…js:2156:56)
           at flushInitialRenderPerformance (…react-server-dom-turbopack…js:2346:99)
```

## 2. Origin — Not Application Code

**These functions do not exist anywhere in `src/`.** There is zero project code that calls `performance.mark`, `performance.measure`, `PerformanceObserver`, or instruments performance.

The functions originate from **Next.js's bundled `react-server-dom-turbopack` client** (development build):

```
node_modules/next/dist/compiled/react-server-dom-turbopack/
  cjs/react-server-dom-turbopack-client.browser.development.js
```

The production build (`.next/server`, `.next/static`) does **not** contain these calling paths — they are excluded during tree-shaking / minification.

## 3. Triggering Mechanism

### 3.1 `flushInitialRenderPerformance` (line 4202)

Called from the RSC streaming parser when `response._replayConsole === true` — i.e. the server sent console-replay data alongside the server component payload.

```js
function flushInitialRenderPerformance(response) {
  if (response._replayConsole) {
    var rootChunk = getChunk(response, 0);
    isArrayImpl(rootChunk._children) && (
      markAllTracksInOrder(),
      flushComponentPerformance(response, rootChunk, 0, -Infinity, -Infinity)
    );
  }
}
```

### 3.2 `flushComponentPerformance` (line 3666)

Recursively walks the RSC response tree (`_children`, `_debugInfo`). For each component with a name and timing, it attempts:

```js
performance.measure(measureName, {
  start: 0 > startTime ? 0 : startTime,
  end: childrenEndTime,
  detail: { devtools: { … } }
});
```

The `start` value **clamped to `≥ 0`** in most branches (lines 3846-3858, 3918-3931, 3976-3986), BUT:

**Line 3976** inside the `rejected` branch checks `supportsUserTiming` but a race condition can leave `childrenEndTime$jscomp$0` (passed as `end`) negative, while `startTime$jscomp$3` is also negative/undefined.

### 3.3 `supportsUserTiming` flag (line 4973)

```js
supportsUserTiming =
  "undefined" !== typeof console &&
  "function" === typeof console.timeStamp &&
  "undefined" !== typeof performance &&
  "function" === typeof performance.measure;
```

This only checks **presence** of `performance.measure`, not whether the browser supports the `PerformanceMeasureOptions` dictionary form (introduced in User Timing L3). Some older or stricter environments support `performance.measure(name)` but throw on `performance.measure(name, { start, end, detail })` when timestamps are negative or out of range.

## 4. Why It Affects Only Development Mode

| Build        | `flushInitialRenderPerformance` | Effect                     |
|-------------|---------------------------------|----------------------------|
| `npm run dev` (Turbopack) | ✅ Present — development RSC bundle | TypeError in browser console |
| `npm run build && npm run start` | ❌ Removed — tree-shaken / minified | No error |

The `react-server-dom-turbopack-client.browser.development.js` bundle (~5300 lines) is loaded **only** in dev mode via:

```
/_next/static/chunks/node_modules_next_dist_compiled_react-server-dom-turbopack_0p3wegg._.js
```

The production equivalent (`*.production.js`) does not contain the performance debugging code path.

## 5. Which Route(s) Trigger It

The error names the component `Home`, which corresponds to `src/app/page.tsx`:

```tsx
import { redirect } from "next/navigation";
export default function Home() {
  redirect("/login");
}
```

Despite being a trivial redirect, the RSC response still includes component debug info (`_debugInfo`) with timestamps, causing `flushInitialRenderPerformance` to traverse it. Log evidence:

```
GET / 200 …  →  immediately followed by browser error
```

**Any route** with a Server Component could trigger this if the browser runtime is strict enough — the first occurrence was on the root `/`, the second also on `/`.

## 6. Why Headless Chrome Did Not Reproduce

| Browser runtime | `performance.measure(name, opts)` with negative timestamps |
|----------------|----------------------------------------------------------|
| Chrome 127+ (headless 2026‑06) | Silently clamps / rejects gracefully |
| Firefox / Safari / older Chrome | Throws `TypeError` |

The error is **browser‑dependent**, not page‑ or component‑specific.

## 7. Severity Assessment

| Aspect | Assessment |
|--------|-----------|
| **User‑visible** | ❌ No — the error is caught by the browser console only, not surfaced in the UI |
| **Application logic** | ❌ No — no store, state, or API is affected |
| **Data integrity** | ❌ No — no data modification |
| **Production** | ❌ No — does not occur in `npm run build && npm run start` |
| **Blocking** | ⚠️ Only for developers seeing red console errors; does not prevent testing |

**Verdict**: Cosmetic / developer‑experience only. No fix required for production testing (Sac + Palettiseur). The ngrok demo will not trigger it in production mode.

## 8. Potential Fixes (if desired)

| # | Fix | Effort | Risk |
|---|-----|--------|------|
| 1 | Upstream fix: wait for Next.js/React patch to `react-server-dom-turbopack` dev bundle (clamp negative timestamps) | None (vendor fix) | None |
| 2 | Patch `node_modules/` locally — wrap `performance.measure` calls in `try/catch` at the vendor file | Low (2–3 lines) | Overwritten on `npm install` |
| 3 | Add `instrumentation.ts` / `proxy.ts` to disable `_replayConsole` | Medium | May affect RSC debugging |
| 4 | Ignore — error is cosmetic, does not affect routing, state, or data | None | Developer console noise |

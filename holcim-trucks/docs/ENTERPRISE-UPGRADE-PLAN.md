# Holcim Trucks — Enterprise Upgrade Plan

**Purpose:** Turn the current Next.js + Prisma + SQLite application into a **professional, scalable, secure** industrial truck circulation platform.  
**Baseline:** Existing stack (Next.js App Router, NextAuth, Prisma, role-based pages) is kept as the **starting point**; components are evolved, not thrown away wholesale.

---

## 1. Target Architecture

### 1.1 What the final architecture should look like

| Layer | Target state |
|-------|----------------|
| **Application** | **Modular monolith** in Next.js (recommended for your scale) *or* a thin BFF + internal **domain/workflow service** if you later split teams. Start with clear **bounded modules** inside one repo: `gate`, `logistics`, `expedition`, `vrac`, `reporting`, `audit`. |
| **API** | **Single ingress**: all mutations go through **use-case handlers** (server-only) that call a **workflow engine** + repositories. Route Handlers remain the HTTP surface but become thin. |
| **Data** | **PostgreSQL** (managed: RDS, Cloud SQL, Azure Database). Prisma remains ORM. **Redis** for sessions (optional), rate limits, pub/sub for real-time fan-out. |
| **Real-time** | **SSE** (same-origin, simpler ops) or **WebSocket** (Socket.IO or `ws` behind sticky sessions) + **Redis pub/sub** so multiple Next instances broadcast consistently. |
| **Jobs** | **Queue** (BullMQ / Inngest / Cloud Tasks) for PDF generation, ERP sync, digest emails, heavy reports—not inline in request. |
| **Observability** | Structured logging (JSON), **OpenTelemetry** traces, metrics (request latency, queue depth, workflow errors), error tracking (Sentry). |

High-level diagram (logical):

```
[Browser] ──HTTPS──> [Next.js: UI + API Routes]
                           │
           ┌───────────────┼───────────────┐
           ▼               ▼               ▼
    [Workflow Service]  [Repositories]  [Event Bus: Redis]
           │               │               │
           ▼               ▼               └──> [SSE/WS clients]
    [PostgreSQL]     [Audit append-only]
```

### 1.2 What should stay

- **Next.js App Router** — UI, SSR/CSR hybrid, Route Handlers as HTTP layer.  
- **NextAuth (or migrate to Auth.js v5)** — credentials or evolve to **OIDC/SAML** (Azure AD, Okta) behind the same session abstraction.  
- **Prisma** — migrations, type safety; keep schema as source of truth.  
- **Domain concepts** — `Truck` (or rename to `Visit`/`TruckVisit`), roles, loading types, VRAC as a **variant** not a parallel universe.  
- **French UX / current screens** — refactor in place; users keep familiar flows during migration.

### 1.3 What should be replaced

| Current | Replace with |
|---------|----------------|
| **SQLite** | **PostgreSQL** (concurrent writers, HA, row-level locking, better indexing). |
| **Ad-hoc `PATCH` as state machine** | **Explicit transition API** + server-side state table (see §3). |
| **Dual timestamp fields** (`loadingStart` vs `loadingStartTime`, etc.) | **Single canonical model** + optional `Event` timestamps (see §2). |
| **Ephemeral client IDs** (`predefined-*`, `custom-*`) without `Client` rows | **Real `Client` records** (or `Counterparty`) + optional “quick create” that **inserts** DB rows. |
| **Local `new PrismaClient()` in VRAC routes** | **Single shared Prisma** + connection pooling (PgBouncer in prod). |
| **Unauthenticated VRAC mutating routes** | **Mandatory `getServerSession` + role checks** identical to main truck routes. |
| **Polling-only UI** | **SSE/WebSocket** for yard board + optional keep slow poll as fallback. |

### 1.4 What should be improved (not fully replaced)

- **Middleware matcher** — extend to **all** `/api/*` routes or centralize auth in a wrapper used by every handler.  
- **Notifications** — keep `Notification` table but add **delivery channels** (in-app + email queue) and **idempotency keys**.  
- **`HistoryLog`** — evolve into **immutable audit events** (see §2); stop overloading “every PATCH” as one opaque line without payload.  
- **PDF** — keep HTML or move to **queued PDF job** + object storage (S3-compatible) for generated artifacts and retention policy.

---

## 2. Database Redesign

### 2.1 Schema direction for enterprise use

**Core principle:** Separate **“what is true now”** (current visit state) from **“what happened”** (append-only events).

Suggested entities (names illustrative; align with your naming conventions):

1. **`Site` / `Plant`** (optional but needed for multi-plant later)  
2. **`Client`** (or `Customer`) — mandatory for sac flows; address, tax ID, credit flags later.  
3. **`TruckVisit`** (rename from `Truck` or keep `Truck` as alias) — **one row = one physical visit** to the site.  
   - Stable: `id`, `siteId`, `matricule`, `loadingType`, `clientId` (FK), `createdAt`.  
   - Current workflow: `status` (enum), `paymentBlocked`, `currentPhase` (optional denormalization for dashboards).  
   - **Do not** store fifteen different “meanings” of time on one row long-term; keep **minimal denormalized** fields for query performance *only if* backed by events.

4. **`VisitEvent`** (append-only) — **every movement and decision**  
   - `id`, `visitId`, `eventType` (enum string), `fromStatus`, `toStatus`, `payload` (JSONB), `actorUserId`, `actorRole`, `source` (`UI`, `API`, `INTEGRATION`), `recordedAt` (server time), `correlationId`.  
   - **Never UPDATE/DELETE** (except legal hold / GDPR process with separate tooling).

5. **`VisitMetric`** (optional, materialized) — denormalized KPI row per visit for fast dashboards: `waitGateMinutes`, `waitLogisticsMinutes`, `loadMinutes`, `yardMinutes`, updated by worker from events.

6. **`User`**, **`Role`**, **`UserRole`** (if you need many-to-many roles later) — start with single role per user + **permission keys** in code or `Permission` table.

7. **`Notification`** — add `channel`, `dedupeKey`, `readAt`, `expiresAt`.

8. **`Outbox`** (optional pattern) — for reliable ERP sync: `id`, `visitId`, `eventType`, `payload`, `status`, `attempts`, `nextAttemptAt`.

### 2.2 How to track every truck movement

Treat a **movement** as a **domain event**, not a status string change alone.

Examples of `eventType`:

- `ARRIVED_REGISTERED`  
- `GATE_AUTHORIZED`  
- `ENTERED_YARD` (if you add weigh-in later)  
- `LOGISTICS_VALIDATED`  
- `PAYMENT_BLOCKED` / `PAYMENT_UNBLOCKED`  
- `LOAD_STARTED`  
- `LOAD_COMPLETED`  
- `DOCUMENT_ISSUED` (PDF)  
- `EXIT_RECORDED`  
- `VISIT_CANCELLED` / `VISIT_ABORTED` (with reason code)

Each event:

- References `visitId`.  
- Carries **JSONB `payload`**: e.g. `{ "codeVAS": "55", "quality": "CPJ_55", "weights": {...} }`.  
- Stores **computed transition**: `fromStatus` → `toStatus` for audit clarity.

**Gate / logistics / expedition** actions **only** append events through the workflow service; they do not “skip” recording.

### 2.3 How to store timestamps properly

**Rule:** One **canonical** time per business fact; duplicates only as caches updated from events.

| Business fact | Canonical storage |
|---------------|-------------------|
| Arrival declared | `VisitEvent` `ARRIVED_REGISTERED` at `recordedAt` + optional `payload.appointmentTime` |
| Gate opened | Event `GATE_AUTHORIZED` + optional denormalized `gateOpenedAt` on visit |
| Logistics validated | Event `LOGISTICS_VALIDATED` |
| Load start / end | Events `LOAD_STARTED`, `LOAD_COMPLETED` with timestamps; mirror to visit columns **only** for list queries if needed |
| Exit | Event `EXIT_RECORDED` + `exitTime` on visit when terminal |

**Deprecate** parallel columns (`loadingStart` vs `loadingStartTime`) after a **migration script** backfills `VisitEvent` from existing rows, then drop redundant columns in a later release.

Use **UTC** in the database; convert to Africa/Casablanca (or plant TZ) at the edge (UI/API formatting).

### 2.4 Immutable history / audit trail

| Requirement | Implementation |
|-------------|----------------|
| Immutability | `VisitEvent` **INSERT only**; DB role for app user: no UPDATE/DELETE on that table. |
| Integrity | PostgreSQL **append-only** can be reinforced with triggers forbidding UPDATE/DELETE, or ship logs to WORM storage for legal extremes. |
| Admin corrections | **Compensating event** `CORRECTION_APPLIED` with `{ reason, originalEventId, diff }` — never silent row edits for workflow facts. |
| Authentication of log | Store `actorUserId`, optional **IP**, **user agent**, `correlationId` from middleware. |

Keep **`HistoryLog`** only during migration; **dual-write** (old + new) then retire old table.

### 2.5 Performance and scalability

- **Indexes:** `(siteId, status, arrivalTime DESC)`, `(matricule, arrivalTime DESC)`, `(loadingType, status)`, GIN on `payload` only if you query JSON heavily.  
- **Partitioning:** partition `VisitEvent` by **month** on `recordedAt` when volume grows.  
- **Read replicas:** reporting queries and heavy dashboards hit replica; writes hit primary.  
- **Pagination:** cursor-based lists for yard board (avoid `OFFSET` on large tables).  
- **Connection pooling:** PgBouncer **transaction** mode compatible with Prisma.  
- **Caching:** Redis cache for “active visits count by status” with short TTL + invalidate on event publish.

---

## 3. Workflow State Machine

### 3.1 Correct truck lifecycle (industrial baseline)

Unify **sac**, **palettiseur**, and **VRAC** as **variants** with **optional steps** (not different status enums per product).

**Recommended canonical statuses** (adjust names to your ops language):

| Status | Meaning |
|--------|---------|
| `REGISTERED` | Arrival recorded (replaces `EN_ATTENTE` semantically). |
| `GATE_RELEASED` | Expedition authorized entry (replaces `ACCES_AUTORISE`). |
| `LOGISTICS_APPROVED` | Order/quality/payment checks done (replaces `VALIDE_LOGISTIQUE`). |
| `LOADING` | Loading in progress (replaces `EN_CHARGEMENT`). |
| `LOADED` | Loading complete, pre-exit (replaces `CHARGE`). |
| `COMPLETED` | Left site / closed (replaces `TERMINE`). |
| `CANCELLED` / `REJECTED` | Explicit terminal states with reason (currently missing). |

**VRAC mapping:** VRAC may skip `GATE_RELEASED` if business says bulk never uses that step—but the **event log** must still record equivalent facts (`LOGISTICS_APPROVED` or `DIRECT_TO_LOADING_APPROVED`) so analytics stay honest.

### 3.2 Valid status transitions (example matrix)

Define a **single** `TRANSITIONS: Record<Status, Status[]>` or DB table `allowed_transition(from, to, variant)`.

Example (sac / palettiseur strict path):

```
REGISTERED        -> GATE_RELEASED
GATE_RELEASED     -> LOGISTICS_APPROVED
LOGISTICS_APPROVED -> LOADING  (if not payment blocked)
LOADING           -> LOADED
LOADED            -> COMPLETED
```

**Payment blocked:** not a separate status; **guard** on `LOADING` entry and **pause** loading transitions; allow `LOGISTICS_APPROVED -> LOGISTICS_APPROVED` only via events `PAYMENT_BLOCKED` without status change, or sub-state `LOADING_SUSPENDED` if you need visibility (optional).

**VRAC fast path (example):**

```
REGISTERED -> LOGISTICS_APPROVED -> LOADING -> LOADED -> COMPLETED
```

### 3.3 How to prevent invalid status changes

1. **Server-only workflow module** — e.g. `applyTransition({ visitId, command, actor })`  
   - Loads visit **with row lock** (`SELECT … FOR UPDATE`) in PostgreSQL inside a transaction.  
   - Validates **current status + command + variant + payment flags**.  
   - Writes `VisitEvent` + updates `TruckVisit.status` + side effects (notifications, outbox).  
2. **Reject raw `PATCH` on `status`** from clients — deprecate generic body merge for workflow fields; split DTOs:  
   - `PATCH /visits/:id/metadata` (remarks, non-workflow)  
   - `POST /visits/:id/actions/gate-release` etc.  
3. **Idempotency** — header `Idempotency-Key` on mutating POSTs to avoid double-click / retry duplicates.

### 3.4 Handling gate, logistics, expedition, loading, exit

| Step | Actor | HTTP shape (example) | State / events |
|------|--------|----------------------|----------------|
| Register arrival | Porte | `POST /visits` | `REGISTERED` + event |
| Authorize gate | Expedition | `POST /visits/:id/actions/gate-release` | `GATE_RELEASED` |
| Validate logistics | Logistics | `POST /visits/:id/actions/logistics-approve` | `LOGISTICS_APPROVED` |
| Block/unblock payment | Logistics | `POST /visits/:id/actions/payment-hold` / `payment-release` | events; guards on load |
| Start load | Expedition | `POST /visits/:id/actions/start-loading` | `LOADING` + timestamps via event |
| End load | Expedition | `POST /visits/:id/actions/complete-loading` | `LOADED` |
| Record exit / close | Expedition / Gate per policy | `POST /visits/:id/actions/complete-visit` | `COMPLETED` |

VRAC **authorize** becomes `POST /visits/:id/actions/vrac-authorize` inside same engine with **variant = VRAC** and allowed transitions table row.

---

## 4. Security and Permissions

### 4.1 Known gaps (from current design)

- VRAC **authorize/complete** (and some list/create routes) **lack session checks** in code paths that were reviewed.  
- **Middleware matcher** does not cover all `/api/*` namespaces; some routes rely only on ad-hoc `getServerSession`.  
- **Generic `PATCH`** allows powerful fields without centralized authorization beyond `paymentBlocked`.  
- **No rate limiting**, **no account lockout**, **no MFA** for industrial-grade identity.  
- **No audit** of who called which API with correlation IDs.  
- **Historique** page: any logged-in user may access (middleware gap); define whether that is acceptable.

### 4.2 Proper RBAC model

Define a **permission matrix** (resource × action × role), e.g.:

| Resource / action | Porte | Logistics | Expedition | Admin |
|-------------------|:-----:|:-----------:|:----------:|:-----:|
| `visit:create` | ✓ | ✓ (VRAC) | | ✓ |
| `visit:read:active` | ✓ | ✓ | ✓ | ✓ |
| `visit:read:completed` | ✓ | ✓ | ✓ | ✓ |
| `action:gate-release` | | | ✓ | ✓ |
| `action:logistics-approve` | | ✓ | | ✓ |
| `action:start-loading` | | | ✓ | ✓ |
| `visit:payment-hold` | | ✓ | | ✓ |
| `vrac:authorize` | | ✓ | | ✓ |
| `user:manage` | | | | ✓ |

Implement as:

- **Server:** `assertPermission(session, "action:gate-release")` in every action handler.  
- **Optional:** persist permissions in DB for dynamic admin without deploy.

### 4.3 Protect APIs correctly

1. **Default deny:** a small `withApiAuth(handler, { permissions })` wrapper for Route Handlers.  
2. **Unify VRAC** under same `/api/visits` or keep `/api/vrac` but **mandatory** wrapper + same permission checks.  
3. **CSRF:** for cookie-based sessions, use **SameSite** cookies + POST-only mutations + Next.js CSRF patterns where applicable.  
4. **Input validation:** **Zod** (already in deps) at every boundary; reject unknown JSON keys for workflow actions.  
5. **Rate limit:** per-IP and per-user on login and on sensitive POSTs (Redis sliding window).  
6. **Security headers:** HSTS, CSP, `X-Content-Type-Options`, etc. via Next config / middleware.

### 4.4 Secure VRAC routes

- Add `getServerSession` + `assertPermission` to **every** VRAC handler.  
- Remove standalone `PrismaClient` instances; use pooled client.  
- Align VRAC **authorize** with logistics permission (not public).  
- Log **authorize** events to `VisitEvent` with VAS/quality payload.

### 4.5 Authentication / authorization upgrades

**Short term:** strengthen passwords policy, bcrypt cost, session expiry, refresh strategy.  
**Medium term:** **OIDC (Azure AD / Entra ID)** for plant operators; map groups → roles.  
**Long term:** **MFA** for admin and logistics; **service accounts** with API keys for integrations (scoped, rotatable).

---

## 5. Real-Time Tracking

### 5.1 Moving from polling to real-time

**Today:** 5s / 3s polling increases load and shows stale data.

**Target:**

- **Primary:** **Server-Sent Events (SSE)** from Next (`GET /api/stream/yard`) for **server → browser** one-way updates (yard board, notification count). Works well behind standard HTTP proxies.  
- **Alternative:** **WebSocket** if you need true duplex (rare for this domain) or very high message volume.  
- **Fan-out:** On each successful `VisitEvent`, publish to **Redis channel** `yard:{siteId}`; each Next instance subscribes and forwards to connected SSE clients for that site.

### 5.2 WebSocket vs SSE (recommendation)

| Criterion | SSE | WebSocket |
|-----------|-----|-----------|
| Ops complexity | Lower | Higher (sticky sessions, reconnect) |
| Direction | Server → client | Bidirectional |
| Reconnection / EventSource | Built-in | DIY |
| **Fit for Holcim Trucks** | **Preferred** for dashboards | Use if you add driver mobile chat or hardware duplex |

### 5.3 What events to push live

Push **small payloads** (not full truck rows every time):

- `visit.created` — `{ visitId, matricule, status, loadingType }`  
- `visit.status.changed` — `{ visitId, from, to, at }`  
- `visit.payment.changed` — `{ visitId, blocked }`  
- `notification.created` — `{ id, title, type }`  
- `metrics.updated` — optional aggregate deltas for KPI tiles

Clients **merge** events into local store or invalidate TanStack Query keys.

**Fallback:** keep 30–60s slow poll if SSE disconnects (battery / proxy issues).

---

## 6. Business Features Missing Today

| Feature | Enterprise intent |
|---------|-------------------|
| **Audit logs** | Immutable `VisitEvent` + security audit (login, failed auth, admin actions) separate table `SecurityAuditLog`. |
| **KPIs** | Live tiles: trucks on site, avg wait by phase, throughput per hour, VRAC vs sac mix. Materialize from events nightly + approximate real-time from Redis counters. |
| **Delay tracking** | SLA timers: e.g. “registered → gate released > 30m” triggers **warning** event + notification. |
| **Waiting time analysis** | Warehouse: BigQuery / Postgres reporting schema; dimensions: client, shift, loading type, product. |
| **Reporting** | Scheduled CSV/PDF exports; role-scoped templates; French labels; retention policy. |
| **Notifications** | In-app + email + optional SMS; severity; quiet hours; digest; link deep into visit detail page. |
| **Enterprise dashboard** | Multi-panel: operational (now), tactical (shift), strategic (weekly); drill-down to visit timeline built from events. |

---

## 7. Refactor Strategy (Progressive, Safe)

**Principle:** *Strangler fig* — new paths wrap old behavior; **feature flags** per plant or global.

### Phase 1 — Safety and correctness (no UX breakage)

1. Add **auth + Zod** to all VRAC and orphan API routes; extend middleware matcher or shared wrapper.  
2. Introduce **`VisitEvent`** table and **dual-write**: every existing `PATCH` / open-gate / VRAC route **also** inserts an event (best-effort mapping of old actions to event types).  
3. Stop exposing raw status in PATCH to clients **gradually**: accept old PATCH for one release, log deprecation warning server-side.  
4. Replace `new PrismaClient()` with shared client.

**Exit criteria:** No unauthenticated mutation; security scan clean; events table growing.

### Phase 2 — Database and workflow core

1. Migrate **SQLite → PostgreSQL** (Prisma migrate; staging first).  
2. Implement **`applyTransition`** server module; route **one** critical flow first (e.g. **open-gate** only) through it while others still legacy.  
3. Normalize **client** creation: quick-add inserts real `Client` rows; migration script for past null `clientId` where inferrable.  
4. Consolidate **timestamp** writes inside transition functions only.

**Exit criteria:** Open gate + one VRAC action use state machine; PostgreSQL in prod.

### Phase 3 — Real-time and operations

1. Add **Redis** + **SSE** endpoint; wire publish on `VisitEvent` insert.  
2. Reduce polling intervals or remove where SSE subscribed.  
3. Introduce **queue** for PDF and external sync.

**Exit criteria:** Yard board updates < 1s latency; PDF off request path.

### Phase 4 — Reporting and hardening

1. **Reporting** views / nightly job; admin KPI dashboard.  
2. **OIDC** if enterprise IdP required; MFA for privileged roles.  
3. Retire **`HistoryLog`** read path in favor of `VisitEvent` timeline UI.

---

## 8. Final Recommendation

**What this project needs to become enterprise-grade:**

1. **PostgreSQL** + pooling + clear **migration path** off SQLite.  
2. **Append-only event log** (`VisitEvent`) as the **system of record** for “what happened,” with a **strict server-side state machine** so status cannot drift via random PATCH.  
3. **Consistent security**: every API route authenticated, authorized, validated; **VRAC** treated as first-class secured domain.  
4. **Real-time yard awareness** via **SSE + Redis pub/sub** (or managed equivalent), not polling alone.  
5. **Operational maturity**: structured logs, traces, queues, rate limits, backups, runbooks.  
6. **Business completeness**: KPIs, delays, reporting, notification channels, and a **timeline UI** per visit from events.

You do **not** need to rewrite the UI framework or abandon Next.js. The highest leverage changes are **data model + workflow enforcement + PostgreSQL + security closure + event-driven real-time**—everything else can follow in measured phases.

---

*Document version: 1.0 — aligns with holcim-trucks codebase as analyzed; adjust enums and role names to your final business glossary.*

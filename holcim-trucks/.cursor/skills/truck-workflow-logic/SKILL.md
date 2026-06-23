---
name: truck-workflow-logic
description: >-
  Explains Holcim truck lifecycle, statuses, roles, sac vs VRAC flows, and which
  API routes enforce transitions. Use when changing truck status, logistics or
  expedition behavior, VRAC authorize/complete, payment blocks, notifications, or
  Prisma Truck/TruckStatus.
disable-model-invocation: true
---

# Truck workflow logic (holcim-trucks)

## Two workflows

Treat **sac / palettiseur** (non-VRAC) and **VRAC** as separate paths. They share the `Truck` model and `TruckStatus` enum but use different endpoints and looser rules on the VRAC side.

| Track | Identifier | List/filter |
|-------|--------------|-------------|
| Standard | `loadingType` absent or not `vrac` | `GET /api/trucks` defaults to `NOT loadingType = vrac` |
| VRAC | `loadingType === "vrac"` (case-insensitive in places) | `GET /api/vrac/trucks`, VRAC-specific mutations |

## Status enum (`TruckStatus`)

Order reflects the **intended** standard (non-VRAC) progression; VRAC may skip intermediate states.

1. `EN_ATTENTE` — registered, waiting at gate  
2. `ACCES_AUTORISE` — gate opened (expedition)  
3. `VALIDE_LOGISTIQUE` — logistics validated order / fields  
4. `EN_CHARGEMENT` — loading in progress  
5. `CHARGE` — loading finished, not yet exited  
6. `TERMINE` — cycle complete (exit / finished)

The UI (e.g. expedition) also sorts and filters using this sequence for non-VRAC trucks.

## Roles (`UserRole`)

- `AGENT_PORTE` — gate / porte flows (see app routes under porte if present).  
- `AGENT_LOGISTIQUE` — validation, `paymentBlocked`, PATCH fields for logistics.  
- `AGENT_EXPEDITION` — open gate, loading start/end, finish truck.  
- `ADMIN` — broader access (e.g. DELETE truck, payment block like logistics).

When adding checks, align with existing patterns: dedicated route handlers enforce critical transitions; `PATCH /api/trucks/[id]` is generic and only special-cases `paymentBlocked` role.

## Standard (non-VRAC) flow — server and UI

| Step | Typical actor | Mechanism |
|------|----------------|-----------|
| Create truck | Registration / API | `POST /api/trucks` → status `EN_ATTENTE` (quantity required unless VRAC). |
| Open gate | Expedition | `POST /api/trucks/[id]/open-gate` — **only** from `EN_ATTENTE` → `ACCES_AUTORISE`; role `AGENT_EXPEDITION` or `ADMIN`. |
| Logistics validate | Logistics | `PATCH /api/trucks/[id]` with `VALIDE_LOGISTIQUE` (and related fields). Triggers notification to expedition. |
| Start / end loading | Expedition | `PATCH` status `EN_CHARGEMENT` / `CHARGE` with timestamps (`loadingStart`, `loadingEnd` in expedition UI). Notifications fire on status changes. |
| Terminate | Expedition | `PATCH` status `TERMINE`. Finished list: `GET /api/trucks/finished` (`status: TERMINE`). |

**Payment block:** Only `AGENT_LOGISTIQUE` or `ADMIN` may set `paymentBlocked` on `PATCH`. UI blocks progression when blocked; notifications inform expedition on block/unblock.

## VRAC flow

VRAC trucks use **`/api/vrac/trucks`** and sub-routes.

- **Create:** `POST /api/vrac/trucks` (VRAC-specific payload; quantity 0). Alternative creation paths may exist via main `POST /api/trucks` with `loadingType: "vrac"` and stricter field checks.  
- **Authorize (logistics → loading):** `PUT /api/vrac/trucks/[id]/authorize` — requires `codeVAS`; quality derived from VAS (`55` → `CPJ_55`, `55+` → `CPJ_55_PLUS`) or explicit `quality`. Sets `EN_CHARGEMENT`, `authorizationTime`, `entryTime`, `loadingStartTime`. Rejects if truck is not VRAC.  
- **Complete:** `PUT /api/vrac/trucks/[id]/complete` — sets `TERMINE`, `loadingEndTime`, `exitTime`. Rejects if not VRAC.

VRAC UI modules: `/vrac/saisie`, `/vrac/logistique` (authorize), `/vrac/chargement` (complete), `/vrac/suivi`.

**Expedition dashboard edge case:** For VRAC, expedition may show actions when status is `EN_ATTENTE` **or** `VALIDE_LOGISTIQUE`-like behavior is folded with VRAC (see `expedition/page.tsx` for `loadingType === "vrac"` branches). Keep VRAC and standard UX consistent when changing status gates.

## PATCH behavior (`/api/trucks/[id]`)

- Accepts a wide `data: body` update — **no** centralized state machine validation for arbitrary status jumps. Side effects: `HistoryLog` on every PATCH; notifications when status becomes `VALIDE_LOGISTIQUE`, `EN_CHARGEMENT`, or `CHARGE`, and when `paymentBlocked` toggles.  
- Prefer **explicit route handlers** (e.g. open-gate, VRAC authorize/complete) when adding new transitions that must be role- or precondition-gated.

## Implementation checklist (when changing workflow)

- [ ] Update `TruckStatus` in `prisma/schema.prisma` + migration if adding/removing statuses.  
- [ ] Sync labels/colors in dashboard and expedition/logistique UIs.  
- [ ] Add or adjust API enforcement (role + `from` status) for any new transition.  
- [ ] Decide notification `targetRole` and `action` in `PATCH` notification block if status-driven alerts matter.  
- [ ] For VRAC, mirror changes in `/api/vrac/trucks/**` and VRAC pages.  
- [ ] Confirm `GET /api/trucks` filters still match product intent (`NOT vrac` default).

## Key files

- Model: `prisma/schema.prisma` (`Truck`, `TruckStatus`, `UserRole`).  
- Standard API: `src/app/api/trucks/route.ts`, `src/app/api/trucks/[id]/route.ts`, `src/app/api/trucks/[id]/open-gate/route.ts`, `src/app/api/trucks/finished/route.ts`.  
- VRAC API: `src/app/api/vrac/trucks/route.ts`, `src/app/api/vrac/trucks/[id]/authorize/route.ts`, `src/app/api/vrac/trucks/[id]/complete/route.ts`.  
- UI: `src/app/expedition/page.tsx`, `src/app/logistique/page.tsx`, `src/app/dashboard/page.tsx`, `src/app/vrac/**/*.tsx`.

Read the current files before editing; behavior evolves and comments here stay high-level.

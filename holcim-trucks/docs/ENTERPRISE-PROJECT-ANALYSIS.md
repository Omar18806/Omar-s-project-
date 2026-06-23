# Holcim Trucks — Enterprise Project Analysis

**Document type:** Technical and business architecture handoff  
**Audience:** Senior enterprise software architects, integration leads, security reviewers  
**Scope:** Repository as implemented (Next.js, Prisma, SQLite, NextAuth). Observations include intentional gaps and inconsistencies.

---

## Table of contents

1. [Executive summary](#1-executive-summary)
2. [Business domain and actors](#2-business-domain-and-actors)
3. [Truck lifecycle and statuses](#3-truck-lifecycle-and-statuses)
4. [Modules and pages](#4-modules-and-pages)
5. [Backend architecture](#5-backend-architecture)
6. [Frontend architecture](#6-frontend-architecture)
7. [Database structure](#7-database-structure)
8. [Relationships between tables](#8-relationships-between-tables)
9. [APIs and endpoints](#9-apis-and-endpoints)
10. [Main business logic by area](#10-main-business-logic-by-area)
11. [Validation logic](#11-validation-logic)
12. [Data flow](#12-data-flow)
13. [Truck circulation and status changes](#13-truck-circulation-and-status-changes)
14. [Timestamps and movement storage](#14-timestamps-and-movement-storage)
15. [Authentication and permissions](#15-authentication-and-permissions)
16. [Real-time features](#16-real-time-features)
17. [Weak points in current architecture](#17-weak-points-in-current-architecture)
18. [Scalability limitations](#18-scalability-limitations)
19. [Missing enterprise features](#19-missing-enterprise-features)
20. [Technology stack reference](#20-technology-stack-reference)
21. [Key source files](#21-key-source-files)

---

## 1. Executive summary

### What the project does

**Holcim Trucks** is a web application for registering trucks at a cement-plant gate, coordinating logistics validation, expedition (loading) operations, and basic reporting. Branding and document copy align with a LafargeHolcim Morocco–style operational context.

### Main business purpose

Digitize **truck yard circulation**:

- Arrival capture  
- Gate authorization  
- Logistics validation (order, quality, payment hold)  
- Loading start and end  
- Completion and optional **bon de chargement** (loading slip) generation  

A parallel **VRAC** (bulk) workflow reuses the same `Truck` entity but uses overlapping screens and partially separate API routes.

### Technical stack

| Layer | Technology |
|-------|--------------|
| Framework | Next.js 16 (App Router) |
| UI | React 19, Tailwind CSS 4 |
| ORM | Prisma 6 |
| Database | SQLite (`DATABASE_URL`) |
| Auth | NextAuth 4 — Credentials provider, JWT sessions, bcrypt |

---

## 2. Business domain and actors

Roles are defined in Prisma as `UserRole`:

| Role | UI label (approx.) | Responsibility |
|------|-------------------|----------------|
| `AGENT_PORTE` | Agent Porte | Truck arrival registration (porte, VRAC saisie). |
| `AGENT_LOGISTIQUE` | Agent Logistique | Validate or adjust orders, quality, payment block; VRAC authorization; palettiseur breakdown. |
| `AGENT_EXPEDITION` | Agent Expédition | Open gate (standard flow), loading lifecycle, PDF slip. |
| `ADMIN` | Administrateur | All operational capabilities plus user administration, history purge, system reset. |

---

## 3. Truck lifecycle and statuses

### 3.1 Canonical status enum (`TruckStatus`)

Defined in `prisma/schema.prisma`:

| Status | Meaning |
|--------|---------|
| `EN_ATTENTE` | Registered; waiting (gate or logistics depending on path). |
| `ACCES_AUTORISE` | Gate opened by expedition; truck may enter; logistics may still validate (standard path). |
| `VALIDE_LOGISTIQUE` | Logistics approved; expedition may start loading if not payment-blocked. |
| `EN_CHARGEMENT` | Loading in progress. |
| `CHARGE` | Loading finished; awaiting finalization / exit. |
| `TERMINE` | Visit cycle closed. |

### 3.2 UI-only status note

The dashboard defines `EN_LOGISTIQUE` in local `statusConfig` for display and stats bucketing. **It is not a Prisma enum value.** Operational data uses `VALIDE_LOGISTIQUE` (and other enum values) from the API.

### 3.3 Standard (sac / palettiseur) flow

1. **Registration** — `POST /api/trucks` → status `EN_ATTENTE`; notifications to expedition and logistics.  
2. **Open gate** — `POST /api/trucks/[id]/open-gate` → only from `EN_ATTENTE` → `ACCES_AUTORISE`; sets `gateOpenedAt`; history and notification created.  
3. **Logistics** — Field updates and validation via `PATCH /api/trucks/[id]`; validation sets `VALIDE_LOGISTIQUE`.  
4. **Expedition** — `PATCH` to `EN_CHARGEMENT` (with `loadingStart`), then `CHARGE` (with `loadingEnd`), then `TERMINE`.  
5. **Historique** — Lists trucks with `status === TERMINE` via `GET /api/trucks/finished`.

### 3.4 VRAC flow

VRAC is identified by `loadingType === "vrac"` (case handling varies by route and UI).

**Creation paths include:**

- `POST /api/vrac/trucks` — minimal payload; optional `status`.  
- `POST /api/trucks` with VRAC body — stricter validation (transporteur, driver name, `codeVAS`, allowed statuses). Carrier and driver are stored in `commentaires` text for this path.  
- Logistics page VRAC form posting to `POST /api/trucks`.

**Dedicated VRAC UI** (`/vrac/...`):

| Step | Route (approx.) | API |
|------|-----------------|-----|
| Saisie | `/vrac/saisie` | Creates via VRAC or trucks API |
| Logistique | `/vrac/logistique` | `GET /api/vrac/trucks?status=EN_ATTENTE`; `PUT .../authorize` |
| Chargement | `/vrac/chargement` | `PUT .../complete` |
| Suivi | `/vrac/suivi` | List + stats endpoints |

VRAC may **skip** `ACCES_AUTORISE` and `VALIDE_LOGISTIQUE`. Authorize sets `EN_CHARGEMENT` directly with VRAC-specific timestamps.

### 3.5 Status change enforcement (summary)

| Mechanism | Strictness |
|-----------|------------|
| `POST .../open-gate` | **Strong:** role check; status must be `EN_ATTENTE`. |
| `PATCH /api/trucks/[id]` | **Weak for arbitrary status:** body merged into update; only `paymentBlocked` changes are role-restricted (logistics or admin). |
| VRAC `authorize` / `complete` | **Medium:** validates `loadingType === "vrac"`; **session checks are absent in those route files** (security gap). |
| UI | **Soft:** buttons gated by displayed status; lists refresh via polling. |

---

## 4. Modules and pages

| Route | Access control | Description |
|-------|----------------|-------------|
| `/` | Public | Redirects to `/login`. |
| `/login` | Public | Email and password login. |
| `/dashboard` | Middleware: authenticated | Non-VRAC truck list by default (`GET /api/trucks`); stats; search and status filter; 5s polling; link to VRAC hub. |
| `/porte` | `AGENT_PORTE`, `ADMIN` | Sac and palettiseur registration → `POST /api/trucks`. |
| `/logistique` | `AGENT_LOGISTIQUE`, `ADMIN` | Trucks in early statuses; edit, validate, payment block, VRAC registration. |
| `/expedition` | `AGENT_EXPEDITION`, `ADMIN` | Sac vs palettiseur tabs; gate, loading actions, PDF; 5s polling. |
| `/historique` | Client: any authenticated user | Finished trucks; admin can clear `HistoryLog` via API (does not delete trucks). **Not listed in middleware matcher** for role-based path protection. |
| `/admin` | `ADMIN` | User list and creation. |
| `/vrac` | Authenticated (middleware) | Role-based cards to submodules. |
| `/vrac/saisie`, `/vrac/logistique`, `/vrac/chargement`, `/vrac/suivi` | Client-side role checks | VRAC-specific workflows. |

Navigation uses `src/components/Navbar.tsx` (links filtered by role). Layout wraps authenticated shell in `AuthWrapper` + `Navbar`.

---

## 5. Backend architecture

- **Style:** Next.js **Route Handlers** under `src/app/api/**/route.ts` (no separate Node/Express service).  
- **Database access:** Shared `PrismaClient` singleton in `src/lib/prisma.ts` (global in non-production).  
- **Auth:** `getServerSession(authOptions)` on most protected handlers.  
- **Cross-cutting:** `HistoryLog` entries on create, gate open, and every truck `PATCH`; `Notification` rows on create, certain status changes, and payment block toggles.

**Implementation inconsistency:** Several VRAC routes instantiate `new PrismaClient()` locally instead of importing `@/lib/prisma`, which bypasses the singleton and can affect connection usage and testing.

---

## 6. Frontend architecture

- **Rendering:** Most pages are `"use client"` components.  
- **Shell:** `src/app/layout.tsx` → `Providers` (session) → `AuthWrapper` (redirect if unauthenticated, except `/login`) → `Navbar` + `main`.  
- **Data:** `fetch` to same-origin APIs.  
- **Updates:** **Polling** — dashboard and expedition typically every **5 seconds**; notification bell every **3 seconds**.  
- **State:** Local React state per page; no global truck store in the reviewed structure.  
- **Copy:** French UI strings; date formatting uses `fr-FR` / `fr-TN` in places.

---

## 7. Database structure

**Provider:** SQLite.

### 7.1 Models overview

| Model | Purpose |
|-------|---------|
| `User` | Operators; unique `email`; bcrypt `password`; `role`. |
| `Client` | Optional master customer; **many gate flows use synthetic client IDs** without persisting to this table. |
| `Truck` | Single row per visit carrying identity, product, workflow status, timestamps, VRAC-related fields. |
| `HistoryLog` | Append-style events with optional links to `User` and `Truck`. |
| `SystemLog` | Administrative actions such as system reset. |
| `Notification` | In-app messages with `targetRole` for filtering. |

### 7.2 Truck fields (grouped)

- **Identity / planning:** `matricule`, `arrivalTime`, `appointmentTime`  
- **Commercial / product:** `clientId`, `productType`, `quantity`, `quality`, `productBreakdown`, `bonDeLogon`, `loadingType`, `articleCode`, `circuit`, `weight`, `tare`, `remarks`  
- **Workflow:** `status`, `paymentBlocked`, `gateOpenedAt`  
- **Timestamps (standard vs VRAC):** `loadingStart`, `loadingEnd` (expedition PATCH) **and** `entryTime`, `loadingStartTime`, `loadingEndTime`, `exitTime` (VRAC authorize/complete) — **dual conventions**  
- **VRAC / logistics:** `vracCommand`, `codeVAS`, `authorizationTime`, `commentaires` (also stores transport text for some creates)

`matricule` is **not** marked `@unique` in the current schema; duplicate plates are possible unless enforced elsewhere.

---

## 8. Relationships between tables

```
User 1──* HistoryLog
Truck 1──* HistoryLog
Client 1──* Truck  (clientId optional on Truck)

Notification — no FK to Truck (uses truckMatricule string)
SystemLog — optional userId / userName text; no FK to User in schema
```

---

## 9. APIs and endpoints

| Method | Path | Auth / notes |
|--------|------|----------------|
| GET, POST | `/api/trucks` | Session required. GET defaults to **excluding** `loadingType = vrac` unless `loadingType` query is set. Supports `status`, `clientId`, `loadingType`, `dateFrom`, `dateTo`. |
| GET, PATCH, DELETE | `/api/trucks/[id]` | Session. PATCH: `paymentBlocked` only for logistics or admin. DELETE: admin. |
| POST | `/api/trucks/[id]/open-gate` | Expedition or admin; status must be `EN_ATTENTE`. |
| GET | `/api/trucks/finished` | Session; returns up to 100 trucks with `status: TERMINE` ordered by `exitTime`. |
| GET, POST | `/api/clients` | Session. GET returns predefined names with synthetic `predefined-{index}` IDs. POST returns `custom-{timestamp}` without DB insert for new names. |
| GET, DELETE | `/api/history` | Session. Optional `truckId`. DELETE: admin only — deletes **HistoryLog** rows only. |
| GET | `/api/notifications` | Session; unread filtered by `targetRole` or null (broadcast). |
| PATCH | `/api/notifications/[id]/read` | Session. |
| GET, POST | `/api/users` | Admin only. |
| GET | `/api/pdf/[id]` | Session; HTML attachment-style bon de chargement. |
| POST | `/api/system/reset` | Admin; body must include `confirm: "RESET"`; deletes trucks and history logs; writes `SystemLog`. |
| GET, POST | `/api/vrac/trucks` | **No session in handler code** for reviewed implementation. |
| GET | `/api/vrac/trucks/stats` (and related `recent`, `finished` if present) | Verify auth on each; stats handler reviewed without session. |
| PUT | `/api/vrac/trucks/[id]/authorize` | **No session in handler code**; validates VRAC and VAS/quality rules. |
| PUT | `/api/vrac/trucks/[id]/complete` | **No session in handler code**. |

Auth routes: `/api/auth/[...nextauth]`.

**Middleware matcher** (see `src/middleware.ts`) includes `/api/trucks`, `/api/clients`, `/api/history` but **not** all API namespaces; individual routes must enforce session consistently.

---

## 10. Main business logic by area

### 10.1 Porte (`/porte`)

- Loading types: **sac** or **palittiseur** (typo persisted in data for palettiseur).  
- Client: searchable list from `/api/clients` (predefined + ephemeral custom IDs).  
- Palettiseur: optional second quality and quantity; `productBreakdown` stored as JSON array `[{ qualite, quantite }]`, total `quantity` summed.  
- Sends `quality` and `productType` from first grade.

### 10.2 Expedition (`/expedition`)

- Queries `GET /api/trucks?loadingType=...` (palettiseur query includes both `palettiseur` and `palittiseur`).  
- Sorts by pipeline order for allowed statuses.  
- Open gate: POST for non-VRAC in `EN_ATTENTE`.  
- VRAC edge case: UI may allow starting loading when `VALIDE_LOGISTIQUE` **or** (`EN_ATTENTE` and VRAC), compensating for VRAC paths that skip validation status.  
- Payment block disables progression.  
- PDF: `GET /api/pdf/[id]` after load completes (from `CHARGE` state UI).

### 10.3 Logistics (`/logistique`)

- Lists trucks in `EN_ATTENTE`, `ACCES_AUTORISE`, or `VALIDE_LOGISTIQUE`.  
- Edit modal restricted to `ACCES_AUTORISE` or `VALIDE_LOGISTIQUE` (not raw `EN_ATTENTE` from list click rules).  
- Palettiseur edits rebuild JSON breakdown and totals.  
- Validate PATCH sets `VALIDE_LOGISTIQUE` for non-VRAC, or VRAC-specific status from form (`EN_ATTENTE` or `EN_CHARGEMENT`).  
- Separate VRAC registration form posts to `POST /api/trucks`.

### 10.4 Quality

- **Sac / porte:** Fixed set (e.g. Swari, Perfecto, Blindée, Prefa) in selects.  
- **Palettiseur:** One or two grades with tonnages in JSON `productBreakdown`.  
- **VRAC authorize:** Mandatory `codeVAS`; maps `55` → `CPJ_55`, `55+` → `CPJ_55_PLUS`; otherwise requires explicit `quality`. VRAC logistics UI may offer additional preset qualities (CLC/CPJ variants).

### 10.5 Palletizer (palettiseur)

- Distinguished primarily by `loadingType` **`palittiseur`** in stored data.  
- Expedition and dashboard queries treat `palettiseur` and `palittiseur` as equivalent where explicitly coded.  
- Display uses `src/lib/productBreakdown.ts` (`parseProductBreakdown`, `formatProductBreakdown`).

### 10.6 Historical tracking

- **`HistoryLog`:** `CREATION_CAMION`, `OUVERTURE_PORTE`, `MODIFICATION_CAMION` (on every PATCH — not a full field-level audit diff).  
- **`Historique` page:** Completed trucks (`TERMINE`) from finished endpoint; dwell time from `arrivalTime` to `exitTime`.  
- **Admin DELETE `/api/history`:** Wipes `HistoryLog` only; truck rows remain.  
- **`SystemLog`:** Records system reset.

---

## 11. Validation logic

| Location | Rules |
|----------|--------|
| `POST /api/trucks` | `matricule` required; `quantity` required unless VRAC; VRAC requires transporteur, driver name, `codeVAS`, `requestedStatus` in `EN_ATTENTE` \| `EN_CHARGEMENT`. |
| `POST .../open-gate` | Truck exists; status exactly `EN_ATTENTE`; role expedition or admin. |
| `PATCH /api/trucks/[id]` | `paymentBlocked` changes restricted to logistics or admin; otherwise wide merge. |
| VRAC `authorize` | Non-empty `codeVAS`; quality derivation or explicit quality; truck must be VRAC. |
| `POST /api/clients` | Non-empty trimmed name. |
| Porte form | Client required for sac/palettiseur; palettiseur second line must be both fields or neither; positive numeric quantities. |

---

## 12. Data flow

1. User authenticates → JWT session with `id` and `role`.  
2. Porte or APIs create `Truck` + `HistoryLog` + `Notification` as implemented.  
3. Dashboard, logistics, expedition poll `GET /api/trucks` (with filters).  
4. State changes via `PATCH` or specialized routes (`open-gate`, VRAC authorize/complete).  
5. Notifications consumed by bell component; marked read via PATCH.  
6. Terminal state `TERMINE` surfaces in historique; PDF reads latest truck by id.

---

## 13. Truck circulation and status changes

- **Circulation** is modeled as **one state column per truck** plus timestamps.  
- **Enforcement** is not a single centralized state machine: one strict transition (open gate) plus permissive PATCH.  
- **Physical steps** are inferred from `gateOpenedAt`, loading timestamps, and VRAC-specific times — not all paths set every field.

---

## 14. Timestamps and movement storage

| Field | Typical setter |
|-------|----------------|
| `arrivalTime` | Registration |
| `appointmentTime` | Optional at registration |
| `gateOpenedAt` | Open-gate API |
| `loadingStart`, `loadingEnd` | Expedition PATCH |
| `entryTime`, `loadingStartTime`, `loadingEndTime`, `exitTime` | VRAC authorize / complete |
| `authorizationTime` | VRAC authorize |
| `createdAt`, `updatedAt` | Prisma |

There is **no separate Movements or Visits table**; analytics derive movement from status history and timestamps plus `HistoryLog` text.

---

## 15. Authentication and permissions

- **NextAuth:** Credentials provider; bcrypt compare; JWT strategy; callbacks attach `id` and `role` to session.  
- **Middleware:** `withAuth` requires token; role checks redirect unauthorized roles away from `/porte`, `/logistique`, `/expedition`, `/admin`.  
- **Client:** `AuthWrapper` redirects unauthenticated users to `/login`.  
- **Gaps:** VRAC mutating routes may lack session checks; middleware matcher does not cover every API route namespace; historique path not role-restricted in middleware.

---

## 16. Real-time features

- **No WebSockets or SSE.**  
- **Near real-time** behavior is implemented with **HTTP polling** (5s and 3s intervals). Adequate for small operator count; not enterprise push semantics.

---

## 17. Weak points in current architecture

1. **Distributed state machine** — Arbitrary status changes possible via PATCH without global transition rules.  
2. **Inconsistent API security** — VRAC write paths and some analytics routes lack session enforcement in code.  
3. **Multiple PrismaClient instances** in VRAC routes.  
4. **SQLite** — single-file limits for HA, concurrent writes, and multi-instance hosting.  
5. **Client master data** — Ephemeral client IDs leave `clientId` null for many trucks.  
6. **Typo `palittiseur`** — permanent unless migrated.  
7. **Dual timestamp columns** — `loadingStart` vs `loadingStartTime` (and VRAC set) complicate reporting.  
8. **Historique DELETE semantics** — Deletes audit logs, not completed truck records; naming is easy to misread for compliance.  
9. **Dashboard** — `vracTrucks` may be computed but not surfaced in the main table (verify on latest branch).  
10. **Schema vs error handling** — Truck create error path references unique `matricule`; schema may not declare uniqueness (verify migrations).  
11. **UI types** — `transporteur` on expedition truck type may not map to a Prisma `Truck` column; VRAC carrier text may live in `commentaires`.

---

## 18. Scalability limitations

- SQLite write throughput and file-level locking.  
- Polling scales linearly with users and poll frequency.  
- No message queue for async work (notifications, PDF, ERP).  
- Monolithic route handlers — no separate BFF or microservice boundaries in-repo.  
- History GET capped (`take: 500`); finished list capped at 100.

---

## 19. Missing enterprise features

- Immutable legal-grade audit trail and tamper evidence.  
- Fine-grained RBAC and policy engine per action.  
- ERP / weighbridge / scale integration.  
- Multi-tenant multi-site model.  
- Email, SMS, or mobile push alerts.  
- WebSocket or SSE for live yard boards.  
- BI exports, scheduled reporting, data warehouse feed.  
- Structured i18n (translations are embedded French).  
- Automated E2E or workflow regression tests (not evidenced as primary deliverable).  
- Full CRM-style client persistence from gate registration.

---

## 20. Technology stack reference

From `package.json`:

- `next` 16.x, `react` / `react-dom` 19.x  
- `prisma`, `@prisma/client`  
- `next-auth` 4.x  
- `bcryptjs`  
- `tailwindcss` 4, `lucide-react`  
- `date-fns`, `zod`, `react-hook-form`, `@hookform/resolvers`  
- `@react-pdf/renderer` (dependency present; bon de chargement reviewed as HTML from API — confirm usage elsewhere)

---

## 21. Key source files

| Area | Path |
|------|------|
| Schema | `prisma/schema.prisma` |
| Prisma client | `src/lib/prisma.ts` |
| Auth | `src/lib/auth.ts`, `src/app/api/auth/[...nextauth]/route.ts` |
| Middleware | `src/middleware.ts` |
| Trucks API | `src/app/api/trucks/route.ts`, `src/app/api/trucks/[id]/route.ts`, `src/app/api/trucks/[id]/open-gate/route.ts`, `src/app/api/trucks/finished/route.ts` |
| VRAC API | `src/app/api/vrac/trucks/**` |
| Clients | `src/app/api/clients/route.ts` |
| History | `src/app/api/history/route.ts` |
| Notifications | `src/app/api/notifications/route.ts`, `src/app/api/notifications/[id]/read/route.ts` |
| PDF | `src/app/api/pdf/[id]/route.ts` |
| Users / system | `src/app/api/users/route.ts`, `src/app/api/system/reset/route.ts` |
| Product breakdown helpers | `src/lib/productBreakdown.ts` |
| UI shell | `src/app/layout.tsx`, `src/components/AuthWrapper.tsx`, `src/components/Navbar.tsx`, `src/components/NotificationBell.tsx` |
| Pages | `src/app/dashboard/page.tsx`, `src/app/porte/page.tsx`, `src/app/logistique/page.tsx`, `src/app/expedition/page.tsx`, `src/app/historique/page.tsx`, `src/app/admin/page.tsx`, `src/app/vrac/**` |
| Seed users | `prisma/seed.ts` |

---

## Document maintenance

- Regenerate or diff this document when **schema**, **middleware**, or **VRAC routes** change materially (especially auth additions).  
- For production hardening, track remediation of items in [§17](#17-weak-points-in-current-architecture) and [§19](#19-missing-enterprise-features) as separate architecture decisions (ADRs).

---

*End of document.*

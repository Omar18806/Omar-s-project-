# AI-to-AI Complete Project Handoff & Architecture Blueprint

**Project:** Holcim Trucks (`flowgate`)
**Stack:** Next.js 16.2.4 / React 19.2.4 / Prisma 6 / SQLite / NextAuth 4
**Purpose:** Industrial truck yard circulation, logistics validation, loading tracking, and loading slip generation.

---

## 1. Executive Summary

Holcim Trucks is a web application for registering trucks at a cement-plant gate, coordinating logistics validation, expedition (loading) operations, and basic reporting in a French-language LafargeHolcim Morocco context.

### Stack at a Glance

| Layer | Technology |
|-------|------------|
| Framework | Next.js 16.2.4 (App Router) |
| UI | React 19.2.4, Tailwind CSS 4, lucide-react |
| Forms | react-hook-form, zod, @hookform/resolvers |
| ORM | Prisma 6.19.3 |
| Database | SQLite (`dev.db`, `DATABASE_URL`) |
| Auth | NextAuth 4 — Credentials provider, JWT sessions, bcryptjs |
| PDF | @react-pdf/renderer (dep) + HTML-based PDF route |

---

## 2. Folder Structure

```
holcim-trucks/
├── docs/
│   ├── ENTERPRISE-PROJECT-ANALYSIS.md     # Full business/technical analysis
│   └── ENTERPRISE-UPGRADE-PLAN.md         # Target architecture & migration plan
├── prisma/
│   ├── schema.prisma                      # Core schema (SQLite)
│   └── seed.ts                            # Default users (porte, logistique, expedition, admin)
├── backups/                               # DB & env snapshots before migrations
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── auth/[...nextauth]/route.ts
│   │   │   ├── trucks/                    # Standard truck CRUD + open-gate + finished
│   │   │   ├── trucks/[id]/
│   │   │   ├── trucks/[id]/open-gate/
│   │   │   ├── trucks/[id]/factory-entry/
│   │   │   ├── trucks/finished/
│   │   │   ├── trucks/factory-entry-pending/
│   │   │   ├── vrac/trucks/              # VRAC-specific: authorize, complete, stats, recent
│   │   │   ├── clients/
│   │   │   ├── history/
│   │   │   ├── notifications/
│   │   │   ├── notifications/[id]/read/
│   │   │   ├── pdf/[id]/
│   │   │   ├── users/
│   │   │   └── system/reset/
│   │   ├── dashboard/page.tsx
│   │   ├── porte/page.tsx
│   │   ├── logistique/page.tsx
│   │   ├── expedition/page.tsx
│   │   ├── historique/page.tsx
│   │   ├── admin/page.tsx
│   │   ├── vrac/                          # VRAC sub-modules (saisie, logistique, chargement, suivi)
│   │   ├── suivi-temps/page.tsx
│   │   ├── tracking-time/page.tsx
│   │   ├── login/page.tsx
│   │   ├── layout.tsx
│   │   ├── page.tsx                       # Redirect root → /login
│   │   └── globals.css
│   ├── components/
│   │   ├── Navbar.tsx                     # Role-filtered navigation
│   │   ├── NotificationBell.tsx           # 3s polling notification component
│   │   ├── AuthWrapper.tsx                # Client-side auth guard
│   │   └── Providers.tsx                  # Session provider wrapper
│   ├── lib/
│   │   ├── prisma.ts                      # PrismaClient singleton
│   │   ├── auth.ts                        # NextAuth config (callbacks, providers, JWT)
│   │   ├── predefinedClients.ts           # Static client list + ephemeral IDs
│   │   ├── productBreakdown.ts            # JSON parsing/formatting for palettiseur
│   │   └── domain/
│   │       ├── truckStatus.ts
│   │       ├── truckWorkflow.ts
│   │       ├── loadingType.ts
│   │       ├── validation.ts
│   │       ├── formatters.ts
│   │       ├── reporting.ts
│   │       └── palettiseur.ts
│   ├── types/next-auth.d.ts               # Session type augmentation
│   └── middleware.ts                       # Route-level auth & role protection
├── dev.db                                 # SQLite database file
├── package.json
├── tsconfig.json
├── postcss.config.mjs
├── eslint.config.mjs
├── start-dev.cmd                          # Quick dev launcher
├── SYNC-DATABASE.bat                      # Prisma db push + generate wrapper
├── apply-migration.ts                     # Migration helper script
└── AGENTS.md / CLAUDE.md                  # Agent instructions
```

---

## 3. Database Schema

### Enums

```prisma
enum UserRole {
  AGENT_PORTE
  AGENT_LOGISTIQUE
  AGENT_EXPEDITION
  ADMIN
}

enum TruckStatus {
  EN_ATTENTE
  ACCES_AUTORISE
  VALIDE_LOGISTIQUE
  EN_CHARGEMENT
  CHARGE
  TERMINE
}
```

### Models

**User** — Operators with role-based permissions.
- `id` (UUID), `email` (unique), `name`, `password` (bcrypt), `role` (UserRole), timestamps
- Relation: `historyLogs HistoryLog[]`

**Client** — Master customer data (weakly used — many trucks have `clientId: null` or ephemeral IDs).
- `id` (UUID), `name`, `address?`, `city?`, timestamps
- Relation: `trucks Truck[]`

**Truck** — Core entity: one row = one physical visit.
| Category | Fields |
|----------|--------|
| Identity | id, matricule, arrivalTime, appointmentTime |
| Commercial | clientId (FK→Client), productType, quantity, loadingType, quality, articleCode, bonDeLogon, circuit, weight, tare, remarks, productBreakdown (JSON) |
| Workflow | status (TruckStatus), paymentBlocked, gateOpenedAt |
| Standard timestamps | loadingStart, loadingEnd |
| VRAC timestamps | entryTime, loadingStartTime, loadingEndTime, exitTime, authorizationTime |
| Logistics/VRAC | vracCommand, codeVAS, commentaires |

**HistoryLog** — Append-only audit events.
- `id`, `action` (e.g. CREATION_CAMION, OUVERTURE_PORTE, MODIFICATION_CAMION), `details?`
- Relations: `user User?`, `truck Truck?`

**SystemLog** — Admin actions (e.g. system reset).
- `id`, `action`, `details?`, `userId?`, `userName?`

**Notification** — In-app alerts.
- `id`, `title`, `message`, `type` (INFO/SUCCESS/WARNING/ERROR), `truckMatricule?`, `action`, `targetRole?`, `read`, `createdAt`

### Entity Relationship Map

```
User ──1──*── HistoryLog ──*──1── Truck
                                    │
                                    └──0..1── Client
```

---

## 4. Truck Lifecycle & State Machine

### 4.1 Standard Flow (Sac / Palettiseur)

```
Porte Registration → EN_ATTENTE
    ↓ (Agent Expédition: open-gate)
ACCES_AUTORISE
    ↓ (Agent Logistique: validate & approve)
VALIDE_LOGISTIQUE
    ↓ (Agent Expédition: start loading)
EN_CHARGEMENT
    ↓ (Agent Expédition: complete loading)
CHARGE
    ↓ (Agent Expédition: finalize)
TERMINE
```

**Key API:** `POST /api/trucks` → `POST /api/trucks/[id]/open-gate` → `PATCH /api/trucks/[id]` → `PATCH /api/trucks/[id]` → `PATCH /api/trucks/[id]`

### 4.2 VRAC Flow (Bulk)

```
Registration (saisie) → EN_ATTENTE
    ↓ (Agent Logistique: authorize via VRAC endpoint)
EN_CHARGEMENT  (skips ACCES_AUTORISE & VALIDE_LOGISTIQUE)
    ↓ (Agent: complete via VRAC endpoint)
TERMINE
```

**Key API:** `POST /api/vrac/trucks` → `PUT /api/vrac/trucks/[id]/authorize` → `PUT /api/vrac/trucks/[id]/complete`

### 4.3 Critical: Status Enforcement

| Transition Point | Strictness |
|-----------------|------------|
| `open-gate` | **Strong** — role check; status must be `EN_ATTENTE` |
| `PATCH /api/trucks/[id]` | **Weak** — no centralized state machine; arbitrary status changes possible |
| VRAC authorize/complete | **Medium** — validates `loadingType === "vrac"` but **no session check** |

---

## 5. API Reference

### Standard Truck Endpoints

| Method | Path | Auth | Notes |
|--------|------|------|-------|
| GET | `/api/trucks` | Session | Excludes VRAC by default. Supports `status`, `clientId`, `loadingType`, `dateFrom`, `dateTo` filters |
| POST | `/api/trucks` | Session | `matricule` required. VRAC: requires transporteur/driver/codeVAS |
| PATCH | `/api/trucks/[id]` | Session | `paymentBlocked` restricted to LOGISTIQUE/ADMIN; otherwise wide merge |
| DELETE | `/api/trucks/[id]` | ADMIN | Hard delete |
| POST | `/api/trucks/[id]/open-gate` | EXPEDITION/ADMIN | Status must be `EN_ATTENTE` |
| GET | `/api/trucks/finished` | Session | Last 100 `TERMINE` trucks |
| GET/POST | `/api/trucks/factory-entry-pending` | Session | Factory entry queue |

### VRAC Endpoints

| Method | Path | Auth | Notes |
|--------|------|------|-------|
| GET/POST | `/api/vrac/trucks` | **NONE in code** | Session checks missing |
| GET | `/api/vrac/trucks/stats` | **NONE** | |
| GET | `/api/vrac/trucks/recent` | Session | |
| GET | `/api/vrac/trucks/finished` | Session | |
| PUT | `/api/vrac/trucks/[id]/authorize` | **NONE in code** | Derives quality from codeVAS (55→CPJ_55, etc.) |
| PUT | `/api/vrac/trucks/[id]/complete` | **NONE in code** | |

### Supporting Endpoints

| Method | Path | Auth | Notes |
|--------|------|------|-------|
| GET/POST | `/api/clients` | Session | Ephemeral custom IDs; no DB persistence |
| GET/DELETE | `/api/history` | Session/DELETE: ADMIN | DELETE purges HistoryLog only |
| GET | `/api/notifications` | Session | Filtered by `targetRole` |
| PATCH | `/api/notifications/[id]/read` | Session | |
| GET | `/api/pdf/[id]` | Session | HTML-based bon de chargement |
| POST | `/api/system/reset` | ADMIN | Requires `{ "confirm": "RESET" }` |
| GET/POST | `/api/users` | ADMIN | User management |

---

## 6. Frontend Architecture

### Rendering Model
- Most pages are `"use client"` components with local React state
- Layout wrapper: `Providers` (SessionProvider) → `AuthWrapper` (redirect if unauthenticated) → `Navbar` + main content
- No global state store (no Redux/Zustand) — each page manages its own state

### Real-Time Updates
- **No WebSockets or SSE** — all "live" updates via HTTP polling
- Dashboard & Expedition: **5s polling** of `/api/trucks`
- Notification Bell: **3s polling** of `/api/notifications`

### Role-Based UI
- `Navbar.tsx` filters navigation links by `session.user.role`
- Pages use role checks for action buttons (e.g., only LOGISTIQUE sees payment block controls)

### Key Pages

| Route | Roles | Description |
|-------|-------|-------------|
| `/` | Public | Redirects to `/login` |
| `/login` | Public | Email + password login |
| `/dashboard` | Authenticated | Active truck list, stats, 5s polling |
| `/porte` | PORTE, ADMIN | Sac/Palettiseur registration form |
| `/logistique` | LOGISTIQUE, ADMIN | Validate orders, payment block, VRAC create |
| `/expedition` | EXPEDITION, ADMIN | Open gate, loading lifecycle, PDF generation |
| `/historique` | Authenticated | Completed trucks, dwell time |
| `/admin` | ADMIN | User CRUD, history purge, system reset |
| `/vrac/*` | Authenticated (client checks) | VRAC saisie, logistique, chargement, suivi |

---

## 7. Build & Run Commands

```powershell
# 1. Install dependencies
npm install              # Also runs prisma generate via postinstall

# 2. Sync database schema (after any schema.prisma change)
.\SYNC-DATABASE.bat
# Or manually: npx prisma db push && npx prisma generate

# 3. Seed default users
npm run seed

# 4. Run development server
npm run dev
# Or: .\start-dev.cmd
# Opens at http://localhost:3000

# 5. Production build
npm run build
npm run start

# 6. Lint
npm run lint (eslint)

# 7. Regression tests
npm run test:regression  # node scripts/regression-api.mjs
```

### Default Seed Users

| Email | Role |
|-------|------|
| porte@holcim.com | AGENT_PORTE |
| logistique@holcim.com | AGENT_LOGISTIQUE |
| expedition@holcim.com | AGENT_EXPEDITION |
| admin@holcim.com | ADMIN |

---

## 8. ⚠️ Critical Technical Debt & Known Gaps

### MUST-KNOW for any AI working on this project:

1. **Typo in loading type**: `palittiseur` (with `i`) is the stored value in DB. UI queries check for both `palettiseur` and `palittiseur`. Never "fix" this without a full migration.

2. **Dual timestamp columns**: Standard flow uses `loadingStart`/`loadingEnd`; VRAC uses `entryTime`/`loadingStartTime`/`loadingEndTime`/`exitTime`. Reporting must check both sets.

3. **VRAC routes lack session/auth checks** (`/api/vrac/trucks/[id]/authorize`, `/api/vrac/trucks/[id]/complete`, and some list/stats routes). This is a known security gap.

4. **Multiple PrismaClient instances**: Some VRAC routes call `new PrismaClient()` directly instead of importing the singleton from `@/lib/prisma`.

5. **No matricule uniqueness**: License plates (`matricule`) are NOT `@unique` in the schema — duplicate entries allowed.

6. **No centralized state machine**: Except for `open-gate`, truck status can be arbitrarily changed via raw `PATCH`. No transition validation.

7. **Ephemeral clients**: `POST /api/clients` returns synthetic IDs (`predefined-{index}`, `custom-{timestamp}`) without persisting to the `Client` table.

8. **Middleware matcher gap**: The middleware in `src/middleware.ts` does not protect all API route namespaces (notably `/api/vrac/*`).

9. **HistoryLog semantics**: `DELETE /api/history` deletes audit log rows only, NOT the truck records. The action name "clear history" is misleading.

10. **Dashboard-only status**: `EN_LOGISTIQUE` exists in frontend `statusConfig` for display but is NOT a Prisma enum value — must not be used for backend queries.

---

## 9. ⛔ Next.js 16 Breaking Changes — AGENT RULES

This project uses **Next.js 16.2.4** with **React 19.2.4**. Do NOT assume standard v13/v14/v15 patterns apply.

**Rules from `AGENTS.md`:**
> This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

**Check before modifying:**
- Route handler signatures (`Request`, `NextRequest`, `Params` types)
- Turbopack vs webpack behavior
- Metadata API changes
- Image/font loading conventions
- Tailwind CSS 4 configuration (CSS-based, not `tailwind.config.js`)

---

## 10. Key Source Files Reference

| Purpose | File Path |
|---------|-----------|
| DB Schema | `prisma/schema.prisma` |
| Prisma Client | `src/lib/prisma.ts` |
| Auth Config | `src/lib/auth.ts` |
| Auth Route | `src/app/api/auth/[...nextauth]/route.ts` |
| Middleware | `src/middleware.ts` |
| Truck API | `src/app/api/trucks/route.ts` |
| Truck Detail | `src/app/api/trucks/[id]/route.ts` |
| Open Gate | `src/app/api/trucks/[id]/open-gate/route.ts` |
| VRAC API | `src/app/api/vrac/trucks/**` |
| Clients | `src/app/api/clients/route.ts` |
| History | `src/app/api/history/route.ts` |
| Notifications | `src/app/api/notifications/route.ts` |
| PDF | `src/app/api/pdf/[id]/route.ts` |
| Users | `src/app/api/users/route.ts` |
| System Reset | `src/app/api/system/reset/route.ts` |
| Product Helpers | `src/lib/productBreakdown.ts` |
| Predefined Clients | `src/lib/predefinedClients.ts` |
| UI Layout | `src/app/layout.tsx` |
| Auth Wrapper | `src/components/AuthWrapper.tsx` |
| Navbar | `src/components/Navbar.tsx` |
| Notification Bell | `src/components/NotificationBell.tsx` |
| Dashboard | `src/app/dashboard/page.tsx` |
| Porte | `src/app/porte/page.tsx` |
| Logistique | `src/app/logistique/page.tsx` |
| Expedition | `src/app/expedition/page.tsx` |
| Historique | `src/app/historique/page.tsx` |
| Admin | `src/app/admin/page.tsx` |
| Domain Helpers | `src/lib/domain/*.ts` |
| Seed | `prisma/seed.ts` |
| Package | `package.json` |

---

## 11. Future Direction (from ENTERPRISE-UPGRADE-PLAN.md)

The documented 4-phase upgrade plan targets:

| Phase | Focus |
|-------|-------|
| **1 — Safety** | Auth to all VRAC routes, Zod validation, VisitEvent dual-write, shared Prisma |
| **2 — Database** | SQLite → PostgreSQL, applyTransition state machine, normalize clients, consolidate timestamps |
| **3 — Real-time** | Redis + SSE, reduce polling, queue for PDF |
| **4 — Hardening** | Reporting dashboards, OIDC/MFA, retire HistoryLog |

---

*Generated from codebase analysis. Covers all files, routes, and models as implemented in the repository.*

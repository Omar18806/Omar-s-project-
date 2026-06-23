# Audit des Transitions de Statut Camion

Date : 16/06/2026
Auteur : Audit automatisé

---

## 1. Cartes de transition — Il en existe TROIS

| Carte | Fichier | Ligne | Utilisée par | Statuts inclus |
|-------|---------|-------|-------------|----------------|
| `STANDARD_TRANSITIONS` | `src/lib/domain/truckWorkflow.ts:47-54` | Validation réelle (sac/palettiseur) | `EN_ATTENTE` → `ACCES_AUTORISE` → `VALIDE_LOGISTIQUE` → `EN_CHARGEMENT` → `CHARGE` → `TERMINE` |
| `VRAC_TRANSITIONS` | `src/lib/domain/truckWorkflow.ts:56-63` | Validation réelle (vrac) | `EN_ATTENTE` → {`EN_CHARGEMENT`, `ACCES_AUTORISE`} → `VALIDE_LOGISTIQUE` → `EN_CHARGEMENT` → {`TERMINE`} ; `CHARGE` → `TERMINE` |
| `TRANSITIONS` | `src/lib/domain/truckStatus.ts:42-50` | **Mort** — `canTransitionTruckStatus()` n'est appelée nulle part | Inclut `EN_LOGISTIQUE`, autorise `EN_ATTENTE`→direct `EN_CHARGEMENT`, `EN_CHARGEMENT`→direct `TERMINE` |

## 2. Matrice des transitions standards (Sac/Palettiseur)

| De ╲ Vers | `EN_ATTENTE` | `ACCES_AUTORISE` | `VALIDE_LOGISTIQUE` | `EN_CHARGEMENT` | `CHARGE` | `TERMINE` |
|-----------|:-----------:|:---------------:|:------------------:|:--------------:|:-------:|:---------:|
| **`EN_ATTENTE`** | ✓ (idem) | ✓ (open-gate, AGENT_EXPEDITION) | ✗ | ✗ | ✗ | ✗ |
| **`ACCES_AUTORISE`** | ✗ BLOQUÉ (422) | ✓ (idem) | ✓ (PATCH, AGENT_LOGISTIQUE) | ✗ | ✗ | ✗ |
| **`VALIDE_LOGISTIQUE`** | ✗ | ✗ | ✓ (idem) | ✓ (PATCH, AGENT_EXPEDITION) | ✗ | ✗ |
| **`EN_CHARGEMENT`** | ✗ | ✗ | ✗ | ✓ (idem) | ✓ (PATCH, AGENT_EXPEDITION) | ✗ |
| **`CHARGE`** | ✗ | ✗ | ✗ | ✗ | ✓ (idem) | ✓ (PATCH, AGENT_LOGISTIQUE) |
| **`TERMINE`** | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ (idem, aucune modif possible) |

## 3. Matrice des transitions VRAC

| De ╲ Vers | `EN_ATTENTE` | `ACCES_AUTORISE` | `VALIDE_LOGISTIQUE` | `EN_CHARGEMENT` | `CHARGE` | `TERMINE` |
|-----------|:-----------:|:---------------:|:------------------:|:--------------:|:-------:|:---------:|
| **`EN_ATTENTE`** | ✓ (idem) | ✓ *mais aucun endpoint* | ✗ | ✓ (PUT /authorize, AGENT_LOGISTIQUE) | ✗ | ✗ |
| **`ACCES_AUTORISE`** | ✗ | ✓ (idem) | ✓ *mais aucun endpoint* | ✗ | ✗ | ✗ |
| **`VALIDE_LOGISTIQUE`** | ✗ | ✗ | ✓ (idem) | ✓ *mais aucun endpoint* | ✗ | ✗ |
| **`EN_CHARGEMENT`** | ✗ | ✗ | ✗ | ✓ (idem) | ✓ *mais aucun endpoint* | ✓ (PUT /complete, AGENT_LOGISTIQUE) |
| **`CHARGE`** | ✗ | ✗ | ✗ | ✗ | ✓ (idem) | ✓ (PUT /complete, AGENT_LOGISTIQUE) |
| **`TERMINE`** | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ (idem) |

## 4. Problèmes identifiés

### 🔴 Critique : Validation VRAC cassée dans `src/app/logistique/page.tsx:239-257`

La page logistique tente de valider des camions VRAC via :

```
PATCH /api/trucks/${id}
  body: { status: editVracStatus, ... }
```

où `editVracStatus` vaut `"EN_ATTENTE"` ou `"EN_CHARGEMENT"`.

Mais le handler PATCH (`src/app/api/trucks/[id]/route.ts:150-152`) **rejette tous les camions VRAC** :

```ts
if (isVracTruck) {
  return NextResponse.json({ error: "Utilisez les endpoints du workflow VRAC pour modifier un camion VRAC" }, { status: 400 });
}
```

Même sans ce blocage, le statut `"EN_ATTENTE"` serait aussi rejeté (ligne 159-161) :

```ts
if (requestedStatus === "EN_ATTENTE") {
  return NextResponse.json({ error: "Retour au statut en attente non autorisé" }, { status: 422 });
}
```

**Conséquence :** La fonctionnalité "Valider" pour les camions VRAC sur la page logistique **ne fonctionne pas du tout**. Le bouton semble actif mais échoue silencieusement ou avec une erreur.

---

### 🔴 Transition `EN_CHARGEMENT → TERMINE` dans VRAC_TRANSITIONS mais `CHARGE → TERMINE` inaccessible

`VRAC_TRANSITIONS` autorise `CHARGE → TERMINE`, mais il n'y a aucun endpoint VRAC déclenchant cette transition. `completeVracWorkflow` appelle `validateTruckTransition(truck, "TERMINE", ...)` qui réussira depuis `CHARGE`, mais aucun bouton UI ni route API n'existe pour qu'un camion VRAC arrive en statut `CHARGE`.

---

### 🟡 Statut fantôme `EN_LOGISTIQUE`

`EN_LOGISTIQUE` **n'existe pas** dans l'enum Prisma `TruckStatus` (`prisma/schema.prisma:17-24`) qui définit :

```
EN_ATTENTE, ACCES_AUTORISE, VALIDE_LOGISTIQUE, EN_CHARGEMENT, CHARGE, TERMINE
```

Pourtant, `EN_LOGISTIQUE` apparaît dans :
- `TRUCK_STATUSES` (truckStatus.ts:4)
- `TRUCK_STATUS_LABELS` (truckStatus.ts:25)
- `TRUCK_STATUS_COLOR_CLASSES` (truckStatus.ts:35)
- La carte `TRANSITIONS` (truckStatus.ts:45)

Il est **impossible** de définir ce statut via un endpoint. Si une valeur en BDD le contenait (par manipulation directe), le système de transitions ne saurait pas le gérer.

---

### 🟡 Carte `TRANSITIONS` dans `truckStatus.ts` est du code mort

`canTransitionTruckStatus()` n'est jamais appelée par aucun endpoint.

Différences avec `STANDARD_TRANSITIONS` :

| Transition | `TRANSITIONS` (mort) | `STANDARD_TRANSITIONS` (réel) |
|-----------|---------------------|------------------------------|
| `EN_ATTENTE` → `EN_CHARGEMENT` | ✅ Autorisé | ❌ Bloqué |
| `EN_CHARGEMENT` → `TERMINE` | ✅ Autorisé | ❌ Bloqué |
| `CHARGE` → `TERMINE` | ✅ Autorisé | ✅ Autorisé |

Un développeur consultant `truckStatus.ts` pourrait croire ces transitions valides.

---

### 🟡 Chemins VRAC inaccessibles

`VRAC_TRANSITIONS` définit un chemin secondaire `EN_ATTENTE → ACCES_AUTORISE → VALIDE_LOGISTIQUE → EN_CHARGEMENT` qui est techniquement valide mais inaccessible :
- Aucun endpoint VRAC ne mène à `ACCES_AUTORISE`
- Aucun endpoint VRAC ne mène à `VALIDE_LOGISTIQUE`
- Seul le chemin direct `EN_ATTENTE → EN_CHARGEMENT` (authorize) est utilisable

---

### 🟡 Pas d'endpoint PATCH pour les camions VRAC

Une fois un camion VRAC créé :
- Seules les modifications via `/authorize` et `/complete` sont possibles
- Aucun moyen de modifier `codeVAS`, `quality`, `commentaires` après création
- Le PATCH standard (`/api/trucks/{id}`) rejette les camions VRAC (ligne 150-152)

## 5. Validation d'accès par rôle — Endpoints standards

| Statut cible | Rôle requis | Endpoint | Workflow |
|-------------|------------|----------|----------|
| `ACCES_AUTORISE` | `AGENT_EXPEDITION` / `ADMIN` | `POST /api/trucks/{id}/open-gate` | `openGateWorkflow` |
| `VALIDE_LOGISTIQUE` | `AGENT_LOGISTIQUE` | `PATCH /api/trucks/{id}` | `validateLogisticsTruckPatchWorkflow` |
| `EN_CHARGEMENT` | `AGENT_EXPEDITION` | `PATCH /api/trucks/{id}` | `startLoadingTruckPatchWorkflow` |
| `CHARGE` | `AGENT_EXPEDITION` | `PATCH /api/trucks/{id}` | `chargeTruckPatchWorkflow` |
| `TERMINE` | `AGENT_LOGISTIQUE` | `PATCH /api/trucks/{id}` | `finalizeTruckPatchWorkflow` |

## 6. Validation d'accès par rôle — Endpoints VRAC

| Statut cible | Rôle requis | Endpoint | Workflow |
|-------------|------------|----------|----------|
| `EN_CHARGEMENT` | `AGENT_LOGISTIQUE` / `ADMIN` | `PUT /api/vrac/trucks/{id}/authorize` | `authorizeVracWorkflow` |
| `TERMINE` | `AGENT_LOGISTIQUE` / `ADMIN` | `PUT /api/vrac/trucks/{id}/complete` | `completeVracWorkflow` |

## 7. Timestamps — Qui définit quoi

| Champ | Standard | VRAC |
|-------|----------|------|
| `arrivalTime` | Serveur (`POST /api/trucks`) | Client (via `POST /api/trucks` ou `POST /api/vrac/trucks`) |
| `gateOpenedAt` | Serveur (open-gate) | — |
| `entryTime` | — | Serveur (authorize) |
| `loadingStart` | Serveur (PATCH → `EN_CHARGEMENT`) | — |
| `loadingStartTime` | — | Serveur (authorize) |
| `loadingEnd` | Serveur (PATCH → `CHARGE`) | — |
| `loadingEndTime` | — | Serveur (complete) |
| `exitTime` | — | Serveur (complete) |
| `authorizationTime` | — | Serveur (authorize) |
| Tous les timestamps | **BLOQUÉS** depuis le client (PATCH standard l.109-115) | Gérés par workflow (acceptés via `POST /api/vrac/trucks`) |

## 8. Recommandations

| # | Priorité | Action | Fichiers concernés |
|---|----------|--------|-------------------|
| 1 | 🔴 Haute | **Corriger la validation VRAC** dans `logistique/page.tsx` — rediriger vers `PUT /api/vrac/trucks/{id}/authorize` pour le flux VRAC, ou créer un endpoint PATCH VRAC dédié | `logistique/page.tsx`, `truckWorkflow.ts`, `api/vrac/trucks/[id]/route.ts` (à créer) |
| 2 | 🟡 Moyenne | **Supprimer `EN_LOGISTIQUE`** de `TRUCK_STATUSES`, labels, couleurs et carte `TRANSITIONS` dans `truckStatus.ts` | `truckStatus.ts` |
| 3 | 🟡 Moyenne | **Supprimer la carte `TRANSITIONS` morte** de `truckStatus.ts` (ou la centraliser avec `STANDARD_TRANSITIONS`/`VRAC_TRANSITIONS`) | `truckStatus.ts` |
| 4 | 🟡 Moyenne | **Nettoyer les chemins morts** de `VRAC_TRANSITIONS` (`ACCES_AUTORISE`, `VALIDE_LOGISTIQUE` ne sont pas pertinents) | `truckWorkflow.ts` |
| 5 | 🟡 Basse | **Centraliser TOUTES les cartes** en un seul fichier source de vérité (`truckWorkflow.ts`) et supprimer les duplications | `truckWorkflow.ts`, `truckStatus.ts` |

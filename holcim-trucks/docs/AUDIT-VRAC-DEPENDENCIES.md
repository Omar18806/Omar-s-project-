# Audit des Dépendances VRAC

Date : 16/06/2026

---

## 1. Toutes les pages qui référencent VRAC

| Page | Type de référence | Lignes clés |
|------|------------------|-------------|
| **`src/app/vrac/page.tsx`** | Hub VRAC — menu avec 4 sous-rubriques + lien | 34-74 |
| **`src/app/vrac/saisie/page.tsx`** | Formulaire de saisie VRAC, POST `/api/vrac/trucks`, GET `/api/vrac/trucks/recent` | 86-192 |
| **`src/app/vrac/logistique/page.tsx`** | Autorisation VRAC, PUT `/api/vrac/trucks/{id}/authorize`, GET `/api/vrac/trucks?status=EN_ATTENTE` | 47-318 |
| **`src/app/vrac/chargement/page.tsx`** | Finalisation VRAC, PUT `/api/vrac/trucks/{id}/complete`, GET `/api/vrac/trucks?status=EN_CHARGEMENT` | 40-275 |
| **`src/app/vrac/suivi/page.tsx`** | Suivi/tracking VRAC, GET `/api/vrac/trucks`, GET `/api/vrac/trucks/stats` | 61-387 |
| **`src/app/logistique/page.tsx`** | Formulaire VRAC intégré (création via POST `/api/trucks`) + tentative de validation via PATCH (cassé) + lien "Aller au workflow VRAC" | 58, 238-257, 275-339, 399, 415, 519-534, 703-707 |
| **`src/app/expedition/page.tsx`** | Affichage conditionnel VRAC dans la liste (transporteur vs client, badge "VRAC - En attente de logistics") | 239, 323-326, 347 |
| **`src/app/dashboard/page.tsx`** | Section VRAC dédiée (`vracTrucks`), compteur, lien "Acceder VRAC" | 41-45, 60, 127-131, 149-153, 281 |
| **`src/app/historique/page.tsx`** | Filtre VRAC, champ `vracCommand`, badge couleur, colonne conditionnelle | 8, 20, 34, 51, 167, 192, 198, 211, 326, 337, 355, 382, 412-424 |
| **`src/app/suivi-temps/page.tsx`** | Section VRAC complète : timestamps différents, `bucketForTruck("vrac")`, métadonnées de section, `isVrac()` conditionnel partout | 15, 102-106, 120-201, 252, 274-279, 288, 337, 355, 544 |
| **`src/components/Navbar.tsx`** | **Aucun** lien VRAC direct (pas dans la nav) | — |

> **Récapitulatif :** 10 pages impactées, dont 4 entièrement dédiées VRAC (`vrac/*`), 4 avec conditionnels VRAC, et 2 avec des sections VRAC.

---

## 2. Toutes les routes API qui référencent VRAC

| Route API | Méthodes | Filtre/sélecteur `loadingType: "vrac"` | Dépendance |
|-----------|----------|----------------------------------------|------------|
| **`src/app/api/vrac/trucks/route.ts`** | GET, POST | `{ loadingType: "vrac" }` + `quantity: 0` par défaut | Entièrement VRAC |
| **`src/app/api/vrac/trucks/[id]/authorize/route.ts`** | PUT | Vérifie `isVracLoadingType()` | Entièrement VRAC |
| **`src/app/api/vrac/trucks/[id]/complete/route.ts`** | PUT | Vérifie `isVracLoadingType()` | Entièrement VRAC |
| **`src/app/api/vrac/trucks/stats/route.ts`** | GET | `{ loadingType: "vrac" }` | Entièrement VRAC |
| **`src/app/api/vrac/trucks/recent/route.ts`** | GET | `{ status: "EN_ATTENTE", loadingType: "vrac" }` | Entièrement VRAC |
| **`src/app/api/vrac/trucks/finished/route.ts`** | GET | `{ status: "TERMINE", loadingType: "vrac" }` | Entièrement VRAC |
| **`src/app/api/trucks/route.ts`** | GET, POST | Bloque VRAC en GET (`NOT: { loadingType: "vrac" }`), mais autorise POST avec `loadingType: "vrac"` (validation conditionnelle) | Conditionnelle |
| **`src/app/api/trucks/[id]/route.ts`** | PATCH | Bloque VRAC (`isVracTruck → error 400`) | Conditionnelle |
| **`src/app/api/trucks/[id]/factory-entry/route.ts`** | POST | Bloque VRAC (`"non applicable au workflow VRAC"`) | Conditionnelle |
| **`src/app/api/trucks/factory-entry-pending/route.ts`** | GET | Exclut VRAC (`NOT: { loadingType: "vrac" }`) | Conditionnelle |
| **`src/app/api/trucks/finished/route.ts`** | GET | Action `"FINALISATION_VRAC"` dans les logs d'historique | Mineure |
| **`src/app/api/pdf/[id]/route.ts`** | GET | **Aucun** — pas de logique VRAC | Aucune |

> **Récapitulatif :** 6 routes entièrement VRAC, 4 routes standard avec conditionnel VRAC, 1 route standard sans dépendance VRAC.

---

## 3. Champs de base de données utilisés exclusivement par VRAC

D'après `prisma/schema.prisma`:

| Champ | Modèle | Usage | Utilisé aussi par standard ? |
|-------|--------|-------|------------------------------|
| `codeVAS` | Truck | Code VAS logistique | **Non** — exclusif VRAC |
| `authorizationTime` | Truck | Horodatage autorisation | **Non** — exclusif VRAC |
| `entryTime` | Truck | Horodatage entrée usine | **Non** — exclusif VRAC |
| `loadingStartTime` | Truck | Début chargement (VRAC) | **Non** — exclusif VRAC (standard utilise `loadingStart`) |
| `loadingEndTime` | Truck | Fin chargement (VRAC) | **Non** — exclusif VRAC (standard utilise `loadingEnd`) |
| `exitTime` | Truck | Horodatage sortie | **Non** — exclusif VRAC |
| `vracCommand` | Truck *(non présent dans le schéma Prisma — utilisé uniquement dans les types TS)* | Commande VRAC | **N/A** — champ inexistant en BDD |

> **Note :** `commentaires` est utilisé par VRAC pour stocker `transporteur | nomConducteur | commentaire`, mais peut aussi être utilisé par des camions standard.

#### Champs partagés mais utilisés différemment

| Champ | Standard | VRAC |
|-------|----------|------|
| `loadingStart` | Début chargement (PATCH → EN_CHARGEMENT) | Jamais utilisé (VRAC utilise `loadingStartTime`) |
| `loadingEnd` | Fin chargement (PATCH → CHARGE) | Jamais utilisé (VRAC utilise `loadingEndTime`) |
| `gateOpenedAt` | Ouverture porte | Jamais utilisé |
| `clientId` / `client` | Client associé | Toujours null (pas de client pour VRAC) |
| `bonDeLogon` | Bon de commande | Toujours null |
| `productBreakdown` | Détail des produits | Toujours null |
| `quantity` | Quantité réelle | Toujours 0 |
| `productType` | Type de produit | Toujours null |

---

## 4. Dépendances Rapports, Notifications, PDF, Dashboard

### Rapports
- **`src/app/historique/page.tsx`** : Rapport avec filtre `vrac` (onglet, colonnes conditionnelles, badge couleur)
- **`src/app/suivi-temps/page.tsx`** : Section VRAC complète dans le suivi des temps (KPI, métadonnées)
- **`src/app/vrac/suivi/page.tsx`** : Monitoring/tracking VRAC avec stats dédiées

### Notifications
- **`src/lib/domain/truckWorkflow.ts`** : Crée des notifications avec `action: "VRAC_AUTHORIZE"` et `action: "VRAC_COMPLETE"`, et `targetRole: "AGENT_LOGISTIQUE"` / `"AGENT_EXPEDITION"`
- **`src/app/api/trucks/route.ts`** : Crée des notifications avec message "Camion VRAC ..." pour les rôles `AGENT_EXPEDITION` et `AGENT_LOGISTIQUE`

### PDF
- **`src/app/api/pdf/[id]/route.ts`** : **Aucune** dépendance VRAC. Le PDF utilise `client.name` (toujours null pour VRAC), `transporteur`, `bonDeLogon` (toujours null pour VRAC). Générer un PDF pour un camion VRAC produirait un document incorrect/incomplet.

### Dashboard
- **`src/app/dashboard/page.tsx`** : Section VRAC dédiée (`vracTrucks.filter()`, compteur, bouton "Acceder VRAC")

---

## 5. Ce qui casserait si VRAC était supprimé

### 🔴 Casses franches (erreurs à la compilation ou au runtime)

| Composant | Symptôme |
|-----------|----------|
| Routes `src/app/api/vrac/*` (6 fichiers) | Fichier inexistant → 404 sur tous les appels |
| Pages `src/app/vrac/*` (5 fichiers) | Routes inexistantes → 404 |
| `isVracLoadingType()` dans `loadingType.ts` | Appels existants → retournerait `false` pour tous, supprimant la logique conditionnelle |
| `VRAC_TRANSITIONS` dans `truckWorkflow.ts` | Plus jamais sélectionnée (tous les camions → `STANDARD_TRANSITIONS`) |
| `authorizeVracWorkflow()` dans `truckWorkflow.ts` | Fonction appelée depuis `api/vrac/trucks/[id]/authorize` (plus de route) |
| `completeVracWorkflow()` dans `truckWorkflow.ts` | Fonction appelée depuis `api/vrac/trucks/[id]/complete` (plus de route) |
| `getVracAuthorizeUpdateData()`, `getVracCompleteUpdateData()` | Fonctions exportées, non appelées |
| `isValidVracStatus()` dans `validation.ts` | Plus appelé depuis les routes POST |

### 🟡 Conséquences sur les pages standard

| Page | Effet |
|------|-------|
| `logistique/page.tsx` | `isVrac` sera toujours `false` → le formulaire VRAC (`vracForm`, `handleVracSubmit`) et le statut dédié (`editVracStatus`) deviennent morts. Le bouton "Aller au workflow VRAC" doit être supprimé. |
| `expedition/page.tsx` | `isVracLoadingType()` toujours `false` → plus de condition VRAC, le code mort peut être nettoyé |
| `dashboard/page.tsx` | `vracTrucks.filter()` retournera toujours `[]`, la section VRAC et le lien "Acceder VRAC" deviennent morts |
| `historique/page.tsx` | Le filtre `vrac` retournera toujours `[]`, les colonnes conditionnelles (`vracCommand`, badge) deviennent mortes |
| `suivi-temps/page.tsx` | La section VRAC (`bucketForTruck("vrac")`) sera toujours vide, `isVrac()` toujours `false` → code mort |
| `api/trucks/route.ts` | Les branches `isVrac` ne seront plus exécutées → code mort (validation, notifications "Camion VRAC...") |
| `api/trucks/[id]/route.ts` | `isVracTruck` toujours `false` → la vérification ligne 150-152 devient morte |
| `api/trucks/[id]/factory-entry/route.ts` | `isVracLoadingType()` toujours `false` → la vérification devient morte |
| `api/trucks/finished/route.ts` | `"FINALISATION_VRAC"` dans les logs ne sera plus jamais produite |
| `api/trucks/factory-entry-pending/route.ts` | `NOT: { loadingType: "vrac" }` devient superflu |

### 🟢 Aucun impact
- `api/pdf/[id]/route.ts` — pas de logique VRAC
- `Navbar.tsx` — pas de lien VRAC
- Toutes les notifications et historyLogs standards (standard flow unaffected)

---

## 6. Fichiers à supprimer

### Routes API (6 fichiers)
```
src/app/api/vrac/trucks/route.ts
src/app/api/vrac/trucks/[id]/authorize/route.ts
src/app/api/vrac/trucks/[id]/complete/route.ts
src/app/api/vrac/trucks/stats/route.ts
src/app/api/vrac/trucks/recent/route.ts
src/app/api/vrac/trucks/finished/route.ts
```

### Pages (5 fichiers)
```
src/app/vrac/page.tsx
src/app/vrac/saisie/page.tsx
src/app/vrac/logistique/page.tsx
src/app/vrac/chargement/page.tsx
src/app/vrac/suivi/page.tsx
```

---

## 7. Fichiers à modifier

| Fichier | Modification |
|---------|-------------|
| `src/lib/domain/truckWorkflow.ts` | Supprimer `VRAC_TRANSITIONS`, `authorizeVracWorkflow()`, `completeVracWorkflow()`, `getVracAuthorizeUpdateData()`, `getVracCompleteUpdateData()`, `VRAC_AUTHORIZE`/`VRAC_COMPLETE` de `WorkflowAction`. Supprimer les notifications VRAC. |
| `src/lib/domain/truckStatus.ts` | Supprimer `canTransitionTruckStatus()` si non utilisé ailleurs |
| `src/lib/domain/loadingType.ts` | Supprimer `"vrac"` de `CanonicalLoadingType`, `LOADING_TYPE_ALIASES`, `LOADING_TYPE_LABELS`, `LOADING_TYPE_BADGE_CLASSES`. Supprimer `isVracLoadingType()`. |
| `src/lib/domain/validation.ts` | Supprimer `isValidVracStatus()` |
| `src/lib/domain/palettiseur.ts` | Supprimer la vérification `isVracLoadingType()` ligne 101 |
| `src/app/api/trucks/route.ts` | Supprimer toutes les branches `isVrac` (validation, `truckData`, notifications) |
| `src/app/api/trucks/[id]/route.ts` | Supprimer `isVracLoadingType` import et vérification ligne 150-152 |
| `src/app/api/trucks/[id]/factory-entry/route.ts` | Supprimer la vérification `isVracLoadingType` |
| `src/app/api/trucks/factory-entry-pending/route.ts` | Supprimer `NOT: { loadingType: "vrac" }` |
| `src/app/api/trucks/finished/route.ts` | Supprimer `"FINALISATION_VRAC"` des actions de log |
| `src/app/api/vrac/trucks/finished/route.ts` | *(supprimé)* |
| `src/app/logistique/page.tsx` | Supprimer `isVracLoadingType`, `vracForm`, `handleVracSubmit`, `editVracStatus`, section "Aller au workflow VRAC", tous les conditionnels VRAC |
| `src/app/expedition/page.tsx` | Supprimer `isVracLoadingType`, les conditionnels VRAC |
| `src/app/dashboard/page.tsx` | Supprimer `isVracLoadingType`, `vracTrucks`, section VRAC, lien "Acceder VRAC" |
| `src/app/historique/page.tsx` | Supprimer `isVracLoadingType`, `vracCommand`, filtre VRAC, colonnes conditionnelles |
| `src/app/suivi-temps/page.tsx` | Supprimer `isVracLoadingType`, `isVrac()`, section `vrac` de `SectionKey`/`SECTION_META`/`SECTION_ORDER`, tous les conditionnels `isVrac(t)` |

---

## 8. Champs de base de données qui deviennent inutilisés

| Champ | Modèle | Statut |
|-------|--------|--------|
| `codeVAS` | Truck | Supprimable |
| `authorizationTime` | Truck | Supprimable |
| `entryTime` | Truck | Supprimable |
| `loadingStartTime` | Truck | Supprimable (standard utilise `loadingStart`) |
| `loadingEndTime` | Truck | Supprimable (standard utilise `loadingEnd`) |
| `exitTime` | Truck | Supprimable |

> **Migration :** ALTER TABLE pour supprimer ces 6 colonnes (ou les garder pour éviter une migration destructive). Aucune donnée standard ne les utilise.

---

## 9. Estimation de la réduction de complexité

| Métrique | Quantité | Estimation |
|----------|----------|------------|
| **Fichiers supprimés** | 11 fichiers | ~2 400 lignes supprimées |
| **Fichiers modifiés** | 15 fichiers | ~500 lignes de conditionnels VRAC supprimés |
| **Lignes de code supprimées** | Total | **~2 900 lignes** |
| **Routes API supprimées** | 6 routes | 5 GET, 2 POST, 2 PUT |
| **Pages supprimées** | 5 pages | ~1 500 lignes |
| **Champs BDD inutilisés** | 6 colonnes | Simplification du schéma |
| **Réduction estimée** | Codebase | **~20-25%** du code total (estimation) |

---

## 10. Plan de migration

### Phase 1 : Nettoyage du domaine (sans effet de bord)
1. `src/lib/domain/loadingType.ts` — supprimer `"vrac"` du type et des mappings, supprimer `isVracLoadingType()`
2. `src/lib/domain/validation.ts` — supprimer `isValidVracStatus()`
3. `src/lib/domain/palettiseur.ts` — supprimer la ligne 101-102
4. `src/lib/domain/truckWorkflow.ts` — supprimer toutes les fonctions/transitions VRAC
5. `src/lib/domain/truckStatus.ts` — supprimer code mort si applicable

### Phase 2 : Routes API standard — retrait des conditionnels VRAC
6. `src/app/api/trucks/route.ts` — supprimer toutes les branches `if (isVrac)`
7. `src/app/api/trucks/[id]/route.ts` — supprimer le blocage VRAC
8. `src/app/api/trucks/[id]/factory-entry/route.ts` — supprimer la vérification
9. `src/app/api/trucks/factory-entry-pending/route.ts` — supprimer `NOT: { loadingType: "vrac" }`
10. `src/app/api/trucks/finished/route.ts` — supprimer `"FINALISATION_VRAC"`

### Phase 3 : Pages — retrait des conditionnels VRAC
11. `logistique/page.tsx` — supprimer formulaire VRAC, `editVracStatus`, liens
12. `expedition/page.tsx` — supprimer conditionnels
13. `dashboard/page.tsx` — supprimer section VRAC
14. `historique/page.tsx` — supprimer filtre VRAC et colonnes
15. `suivi-temps/page.tsx` — supprimer section VRAC et conditionnels

### Phase 4 : Suppression des fichiers dédiés
16. Supprimer `src/app/vrac/` (5 fichiers)
17. Supprimer `src/app/api/vrac/` (6 fichiers)

### Phase 5 : Base de données (optionnel)
18. Migrer les données VRAC existantes si besoin (archivage)
19. Supprimer les colonnes inutilisées (`codeVAS`, `authorizationTime`, `entryTime`, `loadingStartTime`, `loadingEndTime`, `exitTime`)

### Risques
- **Données VRAC existantes** : Les camions VRAC en BDD avec `loadingType: "vrac"` deviendront orphelins. Après la migration, ils ne seront plus visibles nulle part. À archiver ou migrer avant la suppression des routes.
- **Régression** : Chaque modification doit être testée. Les pages comme `suivi-temps` et `historique` sont complexes et partagent beaucoup de logique avec le workflow standard.

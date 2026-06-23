# Sauvegarde et Restauration de la Base de Données

**Holcim Trucks** — Documentation de sauvegarde et restauration SQLite

---

## Table des matières

1. [Pourquoi sauvegarder ?](#1-pourquoi-sauvegarder-)
2. [Structure des fichiers de base de données](#2-structure-des-fichiers-de-base-de-donnees)
3. [Sauvegarde manuelle](#3-sauvegarde-manuelle)
4. [Sauvegarde automatique (Windows)](#4-sauvegarde-automatique-windows)
5. [Lister les sauvegardes disponibles](#5-lister-les-sauvegardes-disponibles)
6. [Restaurer une sauvegarde](#6-restaurer-une-sauvegarde)
7. [Sécurité et intégrité](#7-securite-et-integrite)
8. [Dépannage](#8-depannage)
9. [Référence des scripts](#9-reference-des-scripts)

---

## 1. Pourquoi sauvegarder ?

La base de données SQLite (`dev.db`) contient toutes les données opérationnelles :
camions enregistrés, mouvements, historique, notifications, utilisateurs.

Sans sauvegarde régulière, une corruption accidentelle (coupure électrique,
suppression involontaire, bug logiciel) peut entraîner une perte totale des
données.

---

## 2. Structure des fichiers de base de données

En mode WAL (Write-Ahead Logging), SQLite utilise trois fichiers :

| Fichier | Rôle |
|---------|------|
| `dev.db` | Fichier principal contenant les données |
| `dev.db-wal` | Journal WAL (écritures en attente d'être intégrées) |
| `dev.db-shm` | Fichier de verrouillage partagé (transactions concurrentes) |

### Comment le backup gère le mode WAL

Avant chaque sauvegarde, le script exécute automatiquement :

```sql
PRAGMA wal_checkpoint(TRUNCATE);
```

Cette commande :
1. **Vide le journal WAL** dans le fichier principal `dev.db`
2. **Tronque** le fichier WAL
3. Garantit que la copie contient **toutes les données à jour**

Après la copie, le serveur peut recréer un nouveau WAL normalement.

---

## 3. Sauvegarde manuelle

### Commande

```powershell
npm run backup
```

### Déroulement

1. Vérifie que `dev.db` existe
2. Exécute `PRAGMA wal_checkpoint(TRUNCATE)` pour vider le WAL
3. Copie `dev.db` → `backups/backup-YYYYMMDD-HHmmss.db`
4. Vérifie l'en-tête SQLite du fichier copié
5. Supprime les backups les plus anciens si plus de 30 fichiers
6. Affiche un résumé

### Exemple de sortie

```
Base de données trouvée : dev.db (52.0 KB)
Vérification du journal WAL...
Checkpoint WAL effectué avec succès
Copie de dev.db → backups/backup-20260616-143000.db ...

═══════════════════════════════════════
  ✅ SAUVEGARDE TERMINÉE AVEC SUCCÈS
═══════════════════════════════════════
  Fichier   : backup-20260616-143000.db
  Taille    : 52.0 KB
  Date      : 16/06/2026 14:30:00
  Backups   : 3/30 (rotation automatique)
═══════════════════════════════════════
```

---

## 4. Sauvegarde automatique (Windows)

### Planification via script PowerShell

```powershell
.\scripts\schedule-backup.ps1
```

Cela crée une tâche planifiée Windows nommée **HolcimTrucks-DB-Backup**
qui exécute `npm run backup` tous les jours à **02:00**.

### Vérifier la tâche créée

```powershell
Get-ScheduledTask -TaskName "HolcimTrucks-DB-Backup"
```

### Tester la tâche immédiatement

```powershell
Start-ScheduledTask -TaskName "HolcimTrucks-DB-Backup"
```

### Supprimer la planification

```powershell
Unregister-ScheduledTask -TaskName "HolcimTrucks-DB-Backup" -Confirm:$false
```

### Création manuelle (si le script échoue)

1. Ouvrez **Task Scheduler** (`taskschd.msc`)
2. Cliquez sur **Create Basic Task**
3. Nom : `HolcimTrucks-DB-Backup`
4. Déclencheur : **Daily** à **02:00**
5. Action : **Start a program**
   - Program : `cmd.exe`
   - Arguments : `/c cd /d "C:\Users\oooh\Desktop\Omar's Project\holcim-trucks" && npm run backup`
6. Terminer

---

## 5. Lister les sauvegardes disponibles

```powershell
npm run backup:list
```

### Exemple de sortie

```
═══════════════════════════════════════════════════════
  LISTE DES SAUVEGARDES DISPONIBLES
═══════════════════════════════════════════════════════
  N°    Date                  Taille     Fichier
  ────────────────────────────────────────────────────────────
  #1    16/06/2026 14:30:00   52.0 KB    backup-20260616-143000.db
  #2    15/06/2026 02:00:00   48.0 KB    backup-20260615-020000.db
  #3    14/06/2026 02:00:00   47.5 KB    backup-20260614-020000.db
  ────────────────────────────────────────────────────────────
  Total : 3 sauvegarde(s)
═══════════════════════════════════════════════════════
```

Les fichiers sont stockés dans le dossier `backups/` à la racine du projet.

---

## 6. Restaurer une sauvegarde

### ⚠️ Prérequis IMPORTANT

**Le serveur doit être arrêté avant la restauration.**

```powershell
# Arrêter le serveur : Ctrl+C dans la fenêtre du terminal
# Puis lancer la restauration
```

### Mode interactif (recommandé)

```powershell
npm run restore
```

Déroulement :
1. Affiche la liste des sauvegardes disponibles
2. Demande de choisir un numéro
3. Vérifie que le serveur est arrêté (avertit si ce n'est pas le cas)
4. Demande confirmation en tapant `restore`
5. **Crée automatiquement une sauvegarde de sécurité** de l'état actuel
6. Copie le fichier backup → `dev.db`
7. Supprime les fichiers `dev.db-wal` et `dev.db-shm` (obsolètes après restore)
8. Vérifie l'en-tête SQLite du fichier restauré
9. Exécute `PRAGMA integrity_check` pour valider la base
10. Affiche le résultat

### Mode direct (avec nom de fichier)

```powershell
npm run restore -- --file backup-20260616-143000.db
```

### Exemple de sortie (succès)

```
Fichier source : backup-20260616-143000.db (52.0 KB)

═══════════════════════════════════════
  CONFIRMATION DE RESTAURATION
═══════════════════════════════════════
  Sauvegarde : backup-20260616-143000.db
  Date       : 16/06/2026 14:30:00
  Taille     : 52.0 KB
  Destination: dev.db (va être REMPLACÉE)
═══════════════════════════════════════

Taper 'RESTORE' en majuscules pour confirmer : RESTORE
✓ Sauvegarde de sécurité créée : auto-pre-restore-2026-06-16-15-00-00.db
✓ Fichier copié avec succès
✓ Fichier WAL supprimé (dev.db-wal)
✓ Fichier SHM supprimé (dev.db-shm)
Vérification de l'intégrité de la base restaurée...

═══════════════════════════════════════
  ✅ RESTAURATION TERMINÉE AVEC SUCCÈS
═══════════════════════════════════════
  Sauvegarde : backup-20260616-143000.db
  Taille     : 52.0 KB
  Intégrité  : ✅ OK
═══════════════════════════════════════

Prochaines étapes :
  1. Redémarrez le serveur : npm run dev
  2. Vérifiez que les données sont correctes
```

---

## 7. Sécurité et intégrité

### Vérifications automatiques

| Étape | Backup | Restore |
|-------|--------|---------|
| Vérification d'en-tête SQLite | ✅ Oui | ✅ Oui |
| Vérification d'intégrité (`PRAGMA integrity_check`) | — | ✅ Oui |
| Backup de sécurité avant opération | — | ✅ Oui (auto-pre-restore-*.db) |
| Rotation automatique (30 max) | ✅ Oui | — |

### Procédure en cas d'échec

Si une restauration échoue, une **sauvegarde de sécurité** est automatiquement
créée dans `backups/auto-pre-restore-*.db`. Vous pouvez la restaurer à son tour
pour revenir à l'état précédent :

```powershell
npm run restore -- --file auto-pre-restore-2026-06-16-15-00-00.db
```

---

## 8. Dépannage

### "Base de données introuvable"

```
ERREUR : Base de données introuvable : ...\dev.db
```

→ Vous n'êtes pas dans le bon répertoire. Exécutez la commande depuis la racine
  du projet : `C:\Users\oooh\Desktop\Omar's Project\holcim-trucks`

### "Le serveur semble être en cours d'exécution"

```
⚠️  ATTENTION : Le serveur semble être en cours d'exécution (port 3000).
```

→ Arrêtez le serveur avec `Ctrl+C` dans sa fenêtre, puis relancez la restauration.
  Si vous êtes sûr que le serveur est arrêté, vous pouvez ignorer cet avertissement.

### "En-tête SQLite invalide"

```
ERREUR : Le fichier de sauvegarde ne contient pas un en-tête SQLite valide !
```

→ Le fichier de sauvegarde est corrompu. Utilisez une sauvegarde plus ancienne.

### "ÉCHEC DE LA VÉRIFICATION D'INTÉGRITÉ"

```
❌ ÉCHEC DE LA VÉRIFICATION D'INTÉGRITÉ
```

→ La base a été restaurée mais ne passe pas le test d'intégrité. Restaurez
  la sauvegarde de sécurité automatique :

```powershell
npm run restore -- --file auto-pre-restore-2026-06-16-*.db
```

---

## 9. Référence des scripts

| Script | Emplacement | Rôle |
|--------|-------------|------|
| `backup-db.mjs` | `scripts/backup-db.mjs` | Sauvegarde avec checkpoint WAL + rotation |
| `restore-db.mjs` | `scripts/restore-db.mjs` | Restauration avec vérification d'intégrité |
| `schedule-backup.ps1` | `scripts/schedule-backup.ps1` | Planification Windows Task Scheduler |

### Commandes npm

```powershell
npm run backup              # Sauvegarde manuelle
npm run backup:list         # Lister les sauvegardes
npm run restore             # Restauration interactive
npm run restore -- --file backup-xxx.db  # Restauration directe
npm run backup:schedule     # Planifier la sauvegarde automatique
```

---

*Document généré le 16/06/2026 — Holcim Trucks*

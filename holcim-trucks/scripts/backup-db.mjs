import { PrismaClient } from "@prisma/client";
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync, openSync, readSync, closeSync, utimesSync } from "fs";
import { join, resolve } from "path";

const PROJECT_ROOT = resolve(import.meta.dirname, "..");
const DB_PATH = join(PROJECT_ROOT, "dev.db");
const BACKUPS_DIR = join(PROJECT_ROOT, "backups");
const MAX_BACKUPS = 30;
const SQLITE_HEADER = "SQLite format 3\u0000";

function formatTimestamp(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${y}${m}${d}-${hh}${mm}${ss}`;
}

function verifySqliteHeader(filePath) {
  const fd = openSync(filePath, "r");
  const buffer = Buffer.alloc(16);
  readSync(fd, buffer, 0, 16, 0);
  closeSync(fd);
  return buffer.toString("utf8") === SQLITE_HEADER;
}

async function walCheckpoint() {
  const prisma = new PrismaClient();
  try {
    await prisma.$connect();
    const result = await prisma.$queryRawUnsafe(`PRAGMA wal_checkpoint(TRUNCATE);`);
    console.log("Checkpoint WAL effectué avec succès");
    if (Array.isArray(result) && result.length > 0) {
      const row = result[0];
      const log = row.log ?? row[0] ?? "?";
      const checkpointed = row.checkpointed ?? row[1] ?? "?";
      console.log(`  Pages WAL checkpointées : ${checkpointed}, Pages dans le log : ${log}`);
    }
    return true;
  } catch (err) {
    console.error("Échec du checkpoint WAL :", err.message);
    return false;
  } finally {
    await prisma.$disconnect();
  }
}

function getBackupFiles() {
  if (!existsSync(BACKUPS_DIR)) return [];
  return readdirSync(BACKUPS_DIR)
    .filter((f) => f.startsWith("backup-") && f.endsWith(".db") && !f.includes("tmp"))
    .map((f) => ({
      name: f,
      path: join(BACKUPS_DIR, f),
      mtime: statSync(join(BACKUPS_DIR, f)).mtime,
      size: statSync(join(BACKUPS_DIR, f)).size,
    }))
    .sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
}

function rotateBackups() {
  const files = getBackupFiles();
  if (files.length <= MAX_BACKUPS) return 0;
  const toDelete = files.slice(MAX_BACKUPS);
  for (const f of toDelete) {
    unlinkSync(f.path);
    console.log(`  Supprimé (rotation) : ${f.name}`);
  }
  return toDelete.length;
}

async function backup() {
  // 1. Vérifier que la base existe
  if (!existsSync(DB_PATH)) {
    console.error("ERREUR : Base de données introuvable :", DB_PATH);
    process.exit(1);
  }

  const dbSize = statSync(DB_PATH).size;
  console.log(`Base de données trouvée : dev.db (${(dbSize / 1024).toFixed(1)} KB)`);

  // 2. Créer le dossier backups si nécessaire
  if (!existsSync(BACKUPS_DIR)) {
    mkdirSync(BACKUPS_DIR, { recursive: true });
    console.log("Dossier backups créé");
  }

  // 3. Checkpoint WAL
  console.log("Vérification du journal WAL...");
  const checkpointOk = await walCheckpoint();
  if (!checkpointOk) {
    console.warn("AVERTISSEMENT : Le checkpoint WAL a échoué. Tentative de copie directe.");
  }

  // 4. Copie du fichier
  const now = new Date();
  const timestamp = formatTimestamp(now);
  const backupName = `backup-${timestamp}.db`;
  const backupPath = join(BACKUPS_DIR, backupName);

  console.log(`Copie de dev.db → backups/${backupName} ...`);
  copyFileSync(DB_PATH, backupPath);
  utimesSync(backupPath, now, now);

  // 5. Vérification de l'en-tête SQLite
  if (!verifySqliteHeader(backupPath)) {
    console.error("ERREUR : Le fichier de sauvegarde ne contient pas un en-tête SQLite valide !");
    unlinkSync(backupPath);
    console.error("Sauvegarde annulée : fichier corrompu supprimé.");
    process.exit(1);
  }

  const backupSize = statSync(backupPath).size;
  const ratio = dbSize > 0 ? ((backupSize / dbSize - 1) * 100).toFixed(1) : "0";
  const sizeDiff = backupSize >= dbSize ? `+${ratio}%` : `${ratio}%`;

  // 6. Rotation des anciennes sauvegardes
  const deleted = rotateBackups();
  if (deleted > 0) {
    console.log(`Rotation : ${deleted} ancienne(s) sauvegarde(s) supprimée(s)`);
  }

  // 7. Résumé
  const totalBackups = getBackupFiles().length;
  const sizeKB = (backupSize / 1024).toFixed(1);
  console.log("");
  console.log("═══════════════════════════════════════");
  console.log("  ✅ SAUVEGARDE TERMINÉE AVEC SUCCÈS");
  console.log("═══════════════════════════════════════");
  console.log(`  Fichier   : ${backupName}`);
  console.log(`  Taille    : ${sizeKB} KB (${sizeDiff} par rapport à la source)`);
  console.log(`  Date      : ${new Date().toLocaleString("fr-FR")}`);
  console.log(`  Backups   : ${totalBackups}/${MAX_BACKUPS} (rotation automatique)`);
  console.log("═══════════════════════════════════════");
  console.log(`  Commande  : npm run restore -- --file ${backupName}`);
  console.log("═══════════════════════════════════════");
}

// --- CLI dispatch ---
const args = process.argv.slice(2);

if (args.includes("--list")) {
  const files = getBackupFiles();
  if (files.length === 0) {
    console.log("Aucune sauvegarde trouvée dans le dossier backups/");
    process.exit(0);
  }
  console.log("");
  console.log("═══════════════════════════════════════════════════════");
  console.log("  LISTE DES SAUVEGARDES DISPONIBLES");
  console.log("═══════════════════════════════════════════════════════");
  console.log(`  ${"N°".padEnd(4)} ${"Date".padEnd(22)} ${"Taille".padEnd(10)} ${"Fichier"}`);
  console.log("  " + "─".repeat(60));
  files.forEach((f, i) => {
    const num = `#${i + 1}`.padEnd(4);
    const date = f.mtime.toLocaleString("fr-FR").padEnd(22);
    const size = `${(f.size / 1024).toFixed(1)} KB`.padEnd(10);
    console.log(`  ${num} ${date} ${size} ${f.name}`);
  });
  console.log("  " + "─".repeat(60));
  console.log(`  Total : ${files.length} sauvegarde(s) — Maximum : ${MAX_BACKUPS}`);
  console.log("");
  console.log("  Pour restaurer : npm run restore");
  console.log("═══════════════════════════════════════════════════════");
} else {
  await backup();
}

import { openSync, readSync, closeSync } from "fs";
import { copyFileSync, existsSync, readdirSync, statSync, unlinkSync, utimesSync } from "fs";
import { join, resolve } from "path";
import { createInterface } from "readline";
import { PrismaClient } from "@prisma/client";

const PROJECT_ROOT = resolve(import.meta.dirname, "..");
const DB_PATH = join(PROJECT_ROOT, "dev.db");
const DB_WAL_PATH = join(PROJECT_ROOT, "dev.db-wal");
const DB_SHM_PATH = join(PROJECT_ROOT, "dev.db-shm");
const BACKUPS_DIR = join(PROJECT_ROOT, "backups");
const SQLITE_HEADER = "SQLite format 3\u0000";

function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim().toLowerCase());
    });
  });
}

function verifySqliteHeader(filePath) {
  try {
    const fd = openSync(filePath, "r");
    const buffer = Buffer.alloc(16);
    readSync(fd, buffer, 0, 16, 0);
    closeSync(fd);
    return buffer.toString("utf8") === SQLITE_HEADER;
  } catch {
    return false;
  }
}

function getBackupFiles() {
  if (!existsSync(BACKUPS_DIR)) return [];
  return readdirSync(BACKUPS_DIR)
    .filter((f) => f.startsWith("backup-") && f.endsWith(".db"))
    .map((f) => ({
      name: f,
      path: join(BACKUPS_DIR, f),
      mtime: statSync(join(BACKUPS_DIR, f)).mtime,
      size: statSync(join(BACKUPS_DIR, f)).size,
    }))
    .sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
}

async function isServerRunning() {
  try {
    const http = await import("node:http");
    return new Promise((resolve) => {
      const req = http.get("http://127.0.0.1:3000", (res) => {
        res.resume();
        resolve(true);
      });
      req.on("error", () => resolve(false));
      req.setTimeout(2000, () => {
        req.destroy();
        resolve(true);
      });
    });
  } catch {
    return false;
  }
}

async function checkIntegrity() {
  const prisma = new PrismaClient();
  try {
    await prisma.$connect();
    const result = await prisma.$queryRawUnsafe(`PRAGMA integrity_check;`);
    const text =
      Array.isArray(result) && result.length > 0
        ? Object.values(result[0])[0]
        : "ok";
    return { ok: text === "ok", message: String(text) };
  } catch (err) {
    return { ok: false, message: err.message };
  } finally {
    await prisma.$disconnect();
  }
}

async function restoreBackup(backupPath, backupName, skipConfirm) {
  if (!existsSync(backupPath)) {
    console.error("ERREUR : Fichier de sauvegarde introuvable :", backupPath);
    process.exit(1);
  }

  if (!verifySqliteHeader(backupPath)) {
    console.error(
      "ERREUR : Le fichier de sauvegarde est corrompu (en-tête SQLite invalide)"
    );
    process.exit(1);
  }

  const srcSize = statSync(backupPath).size;
  console.log(
    `Fichier source : ${backupName} (${(srcSize / 1024).toFixed(1)} KB)`
  );

  const serverRunning = await isServerRunning();
  if (serverRunning) {
    console.warn("");
    console.warn(
      "⚠️  ATTENTION : Le serveur semble être en cours d'exécution (port 3000)."
    );
    console.warn(
      "   Une restauration avec le serveur actif peut corrompre la base de données."
    );
    const answer = await ask(
      "   Arrêter le serveur d'abord, puis relancer. Continuer quand même ? (o/N) "
    );
    if (answer !== "o" && answer !== "oui") {
      console.log("Restauration annulée par l'utilisateur.");
      process.exit(0);
    }
    console.warn("⚠️  Risque de corruption accepté par l'utilisateur.");
  }

  const srcDate = statSync(backupPath).mtime.toLocaleString("fr-FR");
  console.log("");
  console.log("═══════════════════════════════════════");
  console.log("  CONFIRMATION DE RESTAURATION");
  console.log("═══════════════════════════════════════");
  console.log(`  Sauvegarde : ${backupName}`);
  console.log(`  Date       : ${srcDate}`);
  console.log(`  Taille     : ${(srcSize / 1024).toFixed(1)} KB`);
  console.log(`  Destination: dev.db (va être REMPLACÉE)`);
  console.log("═══════════════════════════════════════");
  console.log("");

  if (!skipConfirm) {
    const confirm = await ask("Taper 'RESTORE' pour confirmer : ");
    if (confirm !== "restore") {
      console.log("Restauration annulée.");
      process.exit(0);
    }
  } else {
    console.log("Mode non-interactif : confirmation automatique.");
  }

  const safetyName = `auto-pre-restore-${new Date()
    .toISOString()
    .replace(/[:.]/g, "-")
    .slice(0, 19)}.db`;
  const safetyPath = join(BACKUPS_DIR, safetyName);
  if (existsSync(DB_PATH)) {
    copyFileSync(DB_PATH, safetyPath);
    const now = new Date();
    utimesSync(safetyPath, now, now);
    console.log(`✓ Sauvegarde de sécurité créée : ${safetyName}`);
  }

  console.log("Restauration en cours...");
  copyFileSync(backupPath, DB_PATH);
  console.log("✓ Fichier copié avec succès");

  if (existsSync(DB_WAL_PATH)) {
    unlinkSync(DB_WAL_PATH);
    console.log("✓ Fichier WAL supprimé (dev.db-wal)");
  }
  if (existsSync(DB_SHM_PATH)) {
    unlinkSync(DB_SHM_PATH);
    console.log("✓ Fichier SHM supprimé (dev.db-shm)");
  }

  if (!verifySqliteHeader(DB_PATH)) {
    console.error(
      "ERREUR : La base restaurée ne contient pas un en-tête SQLite valide !"
    );
    console.error("       Utilisez le fichier de sécurité : backups/" + safetyName);
    process.exit(1);
  }

  console.log("Vérification de l'intégrité de la base restaurée...");
  const integrity = await checkIntegrity();

  if (integrity.ok) {
    const restoredSize = statSync(DB_PATH).size;
    console.log("");
    console.log("═══════════════════════════════════════");
    console.log("  ✅ RESTAURATION TERMINÉE AVEC SUCCÈS");
    console.log("═══════════════════════════════════════");
    console.log(`  Sauvegarde : ${backupName}`);
    console.log(`  Taille     : ${(restoredSize / 1024).toFixed(1)} KB`);
    console.log(`  Intégrité  : ✅ OK`);
    console.log("═══════════════════════════════════════");
    console.log("");
    console.log("Prochaines étapes :");
    console.log("  1. Redémarrez le serveur : npm run dev");
    console.log("  2. Vérifiez que les données sont correctes");
    console.log("");
    console.log("En cas de problème, une sauvegarde de sécurité est disponible :");
    console.log(`     backups/${safetyName}`);
  } else {
    console.error("");
    console.error("═══════════════════════════════════════");
    console.error("  ❌ ÉCHEC DE LA VÉRIFICATION D'INTÉGRITÉ");
    console.error("═══════════════════════════════════════");
    console.error(`  Erreur : ${integrity.message}`);
    console.error("");
    console.error("  La base a été restaurée mais semble corrompue.");
    console.error("  Une sauvegarde de sécurité est disponible :");
    console.error(`     backups/${safetyName}`);
    console.error("═══════════════════════════════════════");
    process.exit(1);
  }
}

function listBackups() {
  const files = getBackupFiles();
  if (files.length === 0) {
    console.log("Aucune sauvegarde trouvée dans le dossier backups/");
    process.exit(0);
  }
  console.log("");
  console.log("═══════════════════════════════════════════════════════");
  console.log("  LISTE DES SAUVEGARDES DISPONIBLES");
  console.log("═══════════════════════════════════════════════════════");
  console.log(
    `  ${"N°".padEnd(4)} ${"Date".padEnd(22)} ${"Taille".padEnd(10)} ${"Fichier"}`
  );
  console.log("  " + "─".repeat(60));
  files.forEach((f, i) => {
    const num = `#${i + 1}`.padEnd(4);
    const date = f.mtime.toLocaleString("fr-FR").padEnd(22);
    const size = `${(f.size / 1024).toFixed(1)} KB`.padEnd(10);
    console.log(`  ${num} ${date} ${size} ${f.name}`);
  });
  console.log("  " + "─".repeat(60));
  console.log(`  Total : ${files.length} sauvegarde(s)`);
  console.log("═══════════════════════════════════════════════════════");
  return files;
}

async function interactiveRestore(skipConfirm) {
  const files = listBackups();
  if (files.length === 0) process.exit(0);

  if (skipConfirm) {
    console.log("Mode non-interactif : restauration de la sauvegarde la plus récente.");
    await restoreBackup(files[0].path, files[0].name, true);
    return;
  }

  console.log("");
  const answer = await ask(
    `Choisir le numéro de la sauvegarde à restaurer (1-${files.length}) : `
  );
  const idx = parseInt(answer, 10) - 1;

  if (isNaN(idx) || idx < 0 || idx >= files.length) {
    console.error("ERREUR : Numéro invalide.");
    process.exit(1);
  }

  await restoreBackup(files[idx].path, files[idx].name, false);
}

// --- CLI dispatch ---
const args = process.argv.slice(2);
const hasYes = args.includes("--yes") || args.includes("-y");
const filteredArgs = args.filter((a) => a !== "--yes" && a !== "-y");

if (filteredArgs.includes("--list") || filteredArgs.includes("-l")) {
  listBackups();
} else if (filteredArgs.includes("--file") || filteredArgs.includes("-f")) {
  const fileIndex =
    filteredArgs.indexOf("--file") !== -1
      ? filteredArgs.indexOf("--file")
      : filteredArgs.indexOf("-f");
  const fileName = filteredArgs[fileIndex + 1];
  if (!fileName) {
    console.error(
      "ERREUR : Vous devez spécifier un nom de fichier après --file"
    );
    console.error(
      "Exemple : npm run restore -- --file backup-20260616-143000.db"
    );
    process.exit(1);
  }
  const backupPath = join(BACKUPS_DIR, fileName);
  await restoreBackup(backupPath, fileName, hasYes);
} else {
  await interactiveRestore(hasYes);
}

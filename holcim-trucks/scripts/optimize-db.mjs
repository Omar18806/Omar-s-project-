import { PrismaClient } from "@prisma/client";

async function main() {
  const prisma = new PrismaClient();
  try {
    console.log("Connecting to the database...");
    await prisma.$connect();

    console.log("Enabling Write-Ahead Logging (WAL) mode...");
    const walResult = await prisma.$queryRawUnsafe(`PRAGMA journal_mode=WAL;`);
    console.log("WAL mode response:", walResult);

    console.log("Setting synchronous mode to NORMAL...");
    const syncResult = await prisma.$queryRawUnsafe(`PRAGMA synchronous=NORMAL;`);
    console.log("Synchronous mode response:", syncResult);

    console.log("Checking current database PRAGMA settings...");
    const journalMode = await prisma.$queryRawUnsafe(`PRAGMA journal_mode;`);
    const synchronous = await prisma.$queryRawUnsafe(`PRAGMA synchronous;`);
    console.log("Resulting settings - Journal Mode:", journalMode, "Synchronous:", synchronous);

    console.log("Database optimization completed successfully.");
  } catch (error) {
    console.error("Failed to optimize database:", error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main();

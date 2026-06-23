/*
  Warnings:

  - Added the required column `updatedAt` to the `Client` table without a default value. This is not possible if the table is not empty.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Client" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "city" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Client" ("address", "city", "createdAt", "id", "name") SELECT "address", "city", "createdAt", "id", "name" FROM "Client";
DROP TABLE "Client";
ALTER TABLE "new_Client" RENAME TO "Client";
CREATE TABLE "new_Truck" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "matricule" TEXT NOT NULL,
    "clientId" TEXT,
    "productType" TEXT,
    "quantity" REAL NOT NULL,
    "arrivalTime" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "appointmentTime" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'EN_ATTENTE',
    "loadingType" TEXT,
    "productBreakdown" TEXT,
    "weight" REAL,
    "remarks" TEXT,
    "loadingStart" DATETIME,
    "loadingEnd" DATETIME,
    "gateOpenedAt" DATETIME,
    "paymentBlocked" BOOLEAN NOT NULL DEFAULT false,
    "articleCode" TEXT,
    "bonDeLogon" TEXT,
    "circuit" TEXT,
    "tare" REAL,
    "commentaires" TEXT,
    "vracCommand" TEXT,
    "quality" TEXT,
    "codeVAS" TEXT,
    "authorizationTime" DATETIME,
    "entryTime" DATETIME,
    "loadingStartTime" DATETIME,
    "loadingEndTime" DATETIME,
    "exitTime" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Truck_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Truck" ("appointmentTime", "arrivalTime", "articleCode", "bonDeLogon", "circuit", "clientId", "createdAt", "gateOpenedAt", "id", "loadingEnd", "loadingStart", "loadingType", "matricule", "paymentBlocked", "productBreakdown", "productType", "quality", "quantity", "remarks", "status", "tare", "updatedAt", "weight") SELECT "appointmentTime", "arrivalTime", "articleCode", "bonDeLogon", "circuit", "clientId", "createdAt", "gateOpenedAt", "id", "loadingEnd", "loadingStart", "loadingType", "matricule", "paymentBlocked", "productBreakdown", "productType", "quality", "quantity", "remarks", "status", "tare", "updatedAt", "weight" FROM "Truck";
DROP TABLE "Truck";
ALTER TABLE "new_Truck" RENAME TO "Truck";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

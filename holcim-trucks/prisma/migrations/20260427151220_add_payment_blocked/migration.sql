-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Truck" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "matricule" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "productType" TEXT NOT NULL,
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Truck_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Truck" ("appointmentTime", "arrivalTime", "clientId", "createdAt", "gateOpenedAt", "id", "loadingEnd", "loadingStart", "loadingType", "matricule", "productBreakdown", "productType", "quantity", "remarks", "status", "updatedAt", "weight") SELECT "appointmentTime", "arrivalTime", "clientId", "createdAt", "gateOpenedAt", "id", "loadingEnd", "loadingStart", "loadingType", "matricule", "productBreakdown", "productType", "quantity", "remarks", "status", "updatedAt", "weight" FROM "Truck";
DROP TABLE "Truck";
ALTER TABLE "new_Truck" RENAME TO "Truck";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

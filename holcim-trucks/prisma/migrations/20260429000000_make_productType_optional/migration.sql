-- Redefine tables to make productType nullable
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Truck" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "matricule" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "productType" TEXT,
    "quantity" REAL NOT NULL,
    "arrivalTime" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "appointmentTime" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'EN_ATTENTE',
    "loadingType" TEXT,
    "quality" TEXT,
    "productBreakdown" TEXT,
    "weight" REAL,
    "remarks" TEXT,
    "loadingStart" DATETIME,
    "loadingEnd" DATETIME,
    "gateOpenedAt" DATETIME,
    "paymentBlocked" BOOLEAN NOT NULL DEFAULT false,
    "circuit" TEXT,
    "tare" REAL,
    "bonDeLogon" TEXT,
    "articleCode" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Truck_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Truck" ("articleCode", "appointmentTime", "arrivalTime", "bonDeLogon", "circuit", "clientId", "createdAt", "gateOpenedAt", "id", "loadingEnd", "loadingStart", "loadingType", "matricule", "paymentBlocked", "productBreakdown", "productType", "quantity", "quality", "remarks", "status", "tare", "updatedAt", "weight") SELECT "articleCode", "appointmentTime", "arrivalTime", "bonDeLogon", "circuit", "clientId", "createdAt", "gateOpenedAt", "id", "loadingEnd", "loadingStart", "loadingType", "matricule", "paymentBlocked", "productBreakdown", "productType", "quantity", "quality", "remarks", "status", "tare", "updatedAt", "weight" FROM "Truck";
DROP TABLE "Truck";
ALTER TABLE "new_Truck" RENAME TO "Truck";
PRAGMA foreign_key_check;
PRAGMA foreign_keys=ON;

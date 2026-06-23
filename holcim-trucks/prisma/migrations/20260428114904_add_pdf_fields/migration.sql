-- AlterTable
ALTER TABLE "Client" ADD COLUMN "address" TEXT;
ALTER TABLE "Client" ADD COLUMN "city" TEXT;

-- AlterTable
ALTER TABLE "Truck" ADD COLUMN "articleCode" TEXT;
ALTER TABLE "Truck" ADD COLUMN "bonDeLogon" TEXT;
ALTER TABLE "Truck" ADD COLUMN "circuit" TEXT;
ALTER TABLE "Truck" ADD COLUMN "tare" REAL;

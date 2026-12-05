-- The myDATA refund migration (20261126180000) ALTERs "MyDataReceipt", but
-- no earlier migration ever created that table: environments seeded by
-- prisma db push (like the k3s lab) had it, but any `prisma migrate deploy`
-- on a fresh database failed with `relation "MyDataReceipt" does not exist`
-- (42P01). This migration inserts the missing base table, idempotently, so
-- it also no-ops on databases that already carry the table.
--
-- Column set mirrors model MyDataReceipt in schema.prisma at the 2026-11
-- state (before the refund columns were added by 20261126180000).

DO $$ BEGIN
  CREATE TYPE "MyDataReceiptStatus" AS ENUM ('PENDING', 'SUBMITTED', 'FAILED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "MyDataDocumentType" AS ENUM ('SALE', 'REFUND');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "MyDataReceipt" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "receiptCase" BIGINT NOT NULL DEFAULT 0,
    "amounts" TEXT NOT NULL,
    "chargeItems" TEXT NOT NULL,
    "payItems" TEXT NOT NULL,
    "tableArea" TEXT,
    "totalAmount" DECIMAL(65,30) NOT NULL,
    "status" "MyDataReceiptStatus" NOT NULL DEFAULT 'PENDING',
    "sandbox" BOOLEAN NOT NULL DEFAULT false,
    "cbReceiptMoment" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mark" TEXT,
    "uid" TEXT,
    "authenticationCode" TEXT,
    "uniqueDocumentIdentifier" TEXT,
    "qrCodeUrl" TEXT,
    "ftReceiptNumber" INTEGER,
    "ftTimestamp" TIMESTAMP(3),
    "ftHash" TEXT,
    "transmissionFailure" BOOLEAN NOT NULL DEFAULT false,
    "providerFooter" TEXT,
    "submittedAt" TIMESTAMP(3),
    "cancelMark" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "documentType" "MyDataDocumentType" NOT NULL DEFAULT 'SALE',
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MyDataReceipt_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "MyDataReceipt_branchId_status_idx" ON "MyDataReceipt"("branchId", "status");
CREATE INDEX IF NOT EXISTS "MyDataReceipt_orderId_createdAt_idx" ON "MyDataReceipt"("orderId", "createdAt");
CREATE INDEX IF NOT EXISTS "MyDataReceipt_createdAt_idx" ON "MyDataReceipt"("createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "MyDataReceipt_refundId_key" ON "MyDataReceipt"("refundId");

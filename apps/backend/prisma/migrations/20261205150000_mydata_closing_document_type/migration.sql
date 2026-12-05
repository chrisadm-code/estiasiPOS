-- The daily cash closing also produces a fiskaltrust receipt (DailyOperations,
-- ftReceiptCase ...2011). That receipt is a CLOSING document of its own, so the
-- fiscal log needs a fourth document type and a key back to the CashClosing
-- that caused it. The unique index is the idempotency guard: one closed day
-- queues exactly one closing receipt, however often the cron runs.
--
-- Greece books the closing receipt as a no-op (no myDATA document), but the
-- Middleware still journals and chains it, and it expects the POS to send it.

DO $$ BEGIN
  ALTER TYPE "MyDataDocumentType" ADD VALUE 'CLOSING';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "MyDataReceipt" ADD COLUMN IF NOT EXISTS "cashClosingId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "MyDataReceipt_cashClosingId_key" ON "MyDataReceipt"("cashClosingId");

-- Business day of a CLOSING row. The composite unique key makes the closing
-- idempotent per branch/day/type even when no CashClosing row exists (a day
-- closed automatically because staff forgot the cash count). NULLs are
-- distinct in Postgres, so sale, refund and cash-movement rows are unaffected.
ALTER TABLE "MyDataReceipt" ADD COLUMN IF NOT EXISTS "closingDate" DATE;
CREATE UNIQUE INDEX IF NOT EXISTS "MyDataReceipt_branchId_closingDate_documentType_key"
  ON "MyDataReceipt"("branchId", "closingDate", "documentType");

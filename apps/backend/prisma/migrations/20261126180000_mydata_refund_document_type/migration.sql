-- myDATA corrections are always new documents, never edits: a refund of a paid
-- sale becomes its own receipt (IsReturn/IsRefund), separate from the sale row.
--
-- Idempotent guards: 20261124500000 (base table) already creates
-- MyDataDocumentType on fresh databases and prisma db push environments
-- (k3s labs) may carry the enum/columns already. Every statement must
-- therefore tolerate reruns, or a fresh `prisma migrate deploy` (CI) dies
-- with 42710/42701 on the second definition.

DO $$ BEGIN
  CREATE TYPE "MyDataDocumentType" AS ENUM ('SALE', 'REFUND');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "MyDataReceipt" ADD COLUMN IF NOT EXISTS "documentType" "MyDataDocumentType" NOT NULL DEFAULT 'SALE';

-- Set on REFUND rows only: which refund caused this document. The unique index
-- is the idempotency guard, so a retried refund cannot fiscalise twice.
ALTER TABLE "MyDataReceipt" ADD COLUMN IF NOT EXISTS "refundId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "MyDataReceipt_refundId_key" ON "MyDataReceipt"("refundId");

-- Set on REFUND rows only: the sale receipt being reversed, used for
-- cbPreviousReceiptReference / ftReceiptCaseData.GR.PreviousReceiptReference.
ALTER TABLE "MyDataReceipt" ADD COLUMN IF NOT EXISTS "originalReceiptId" TEXT;

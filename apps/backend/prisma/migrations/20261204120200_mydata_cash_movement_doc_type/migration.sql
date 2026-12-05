-- Cash movements without a sale are fiscalised as their own receipt kind, so
-- MyDataReceipt needs a third document type. Enum values ride the column
-- default 'SALE', so existing rows are untouched.
DO $$ BEGIN
  ALTER TYPE "MyDataDocumentType" ADD VALUE 'CASH_MOVEMENT';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Discriminate monthly and yearly fiscal closings by document type.
-- They share the composite unique key (branchId, closingDate, documentType)
-- with the DAILY closing, and closingDate stays the period's first day — so a
-- month/year whose day 1 carried a daily closing collided and the period's
-- fiscal closing could never be queued (unique violation rolling back the
-- month/year lock).
--
-- No data migration: monthly and yearly closing rows could never exist under
-- the old documentType (their INSERT always violated the composite unique key
-- on any day-1 collision), so every CLOSING row in production is a daily one.

DO $$ BEGIN
  ALTER TYPE "MyDataDocumentType" ADD VALUE 'MONTHLY_CLOSING';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TYPE "MyDataDocumentType" ADD VALUE 'YEARLY_CLOSING';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

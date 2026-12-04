-- CashClosing carries the signed total of no-sale cash movements (IN minus OUT)
-- that were recorded before the day was closed, so the variance stays auditable.

ALTER TABLE "cash_closings"
  ADD COLUMN "cashMovements" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- CASH_MOVEMENT receipts (no-sale cash drawer movements) are keyed by the
-- CashMovement that caused them, both for traceability and as the
-- idempotency guard for offline re-sends.

ALTER TABLE "MyDataReceipt" ADD COLUMN "cashMovementId" TEXT;
CREATE UNIQUE INDEX "MyDataReceipt_cashMovementId_key" ON "MyDataReceipt"("cashMovementId");

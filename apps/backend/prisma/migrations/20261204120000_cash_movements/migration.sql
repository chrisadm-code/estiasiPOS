-- Cash movements without a sale: float top-ups, cash to the safe/bank, owner
-- withdrawals, tips taken out. Fiscalised in Greece as a fiskaltrust
-- payment-transfer receipt (ftReceiptCase ...0002, "Cash transfer" charge item,
-- not taxable). Amount is signed: positive = into the drawer, negative = out.
-- FK targets use the mapped physical table names: branches / users.

CREATE TYPE "CashMovementDirection" AS ENUM ('IN', 'OUT');

CREATE TABLE "cash_movements" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "occurredOn" DATE NOT NULL,
    "direction" "CashMovementDirection" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clientRequestId" TEXT,

    CONSTRAINT "CashMovement_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "cash_movements_branchId_occurredOn_idx" ON "cash_movements"("branchId", "occurredOn");

-- Idempotency guard for offline re-sends.
CREATE UNIQUE INDEX "CashMovement_clientRequestId_key" ON "cash_movements"("clientRequestId");

ALTER TABLE "cash_movements" ADD CONSTRAINT "CashMovement_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "cash_movements" ADD CONSTRAINT "CashMovement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

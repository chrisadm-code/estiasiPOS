-- The monthly close. Writing this row locks the month: expenses, cash
-- movements and refunds booked into it are refused afterwards, and the frozen
-- figures (snapshot) keep the month's numbers identical even when the rows
-- underneath are corrected later.

CREATE TABLE "monthly_closings" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "snapshotOrders" INTEGER NOT NULL,
    "snapshotGross" DECIMAL(12,2) NOT NULL,
    "snapshotTax" DECIMAL(12,2) NOT NULL,
    "snapshotRefunds" DECIMAL(12,2) NOT NULL,
    "snapshotNetSales" DECIMAL(12,2) NOT NULL,
    "snapshotExpenses" DECIMAL(12,2) NOT NULL,
    "snapshotPayroll" DECIMAL(12,2) NOT NULL,
    "snapshotNetProfit" DECIMAL(12,2) NOT NULL,
    "snapshotExpenseLines" TEXT NOT NULL,
    "snapshotCashSales" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "snapshotCashMovements" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "closedById" TEXT NOT NULL,
    "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,

    CONSTRAINT "MonthlyClosing_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MonthlyClosing_branchId_month_key" ON "monthly_closings"("branchId", "month");

ALTER TABLE "monthly_closings" ADD CONSTRAINT "MonthlyClosing_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "monthly_closings" ADD CONSTRAINT "MonthlyClosing_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

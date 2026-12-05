-- Fiscal year settings + yearly closing (2026-12-05)
ALTER TABLE "restaurants" ADD COLUMN "fiscalYearStartMonth" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE "yearly_closings" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "year" TEXT NOT NULL,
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
    "windowFrom" DATE NOT NULL,
    "windowTo" DATE NOT NULL,
    CONSTRAINT "yearly_closings_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "_YearlyClosingClosedBy" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,
    CONSTRAINT "_YearlyClosingClosedBy_AB_pkey" PRIMARY KEY ("A","B")
);
DO $$ BEGIN
  CREATE INDEX IF NOT EXISTS "_YearlyClosingClosedBy_B_index" ON "_YearlyClosingClosedBy"("B");
  ALTER TABLE "yearly_closings" ADD CONSTRAINT "yearly_closings_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  ALTER TABLE "yearly_closings" ADD CONSTRAINT "yearly_closings_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  ALTER TABLE "_YearlyClosingClosedBy" ADD CONSTRAINT "_YearlyClosingClosedBy_A_fkey" FOREIGN KEY ("A") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  ALTER TABLE "_YearlyClosingClosedBy" ADD CONSTRAINT "_YearlyClosingClosedBy_B_fkey" FOREIGN KEY ("B") REFERENCES "yearly_closings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "yearly_closings_branchId_year_key" ON "yearly_closings"("branchId", "year");
ALTER TYPE "ReportFrequency" ADD VALUE IF NOT EXISTS 'YEARLY';

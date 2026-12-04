# OrderRestro 1.43.0 (draft)

**New**
- **Cash movements (no sale).** Accounting records money that moves through the drawer without a sale: float top-ups, cash to the safe or bank, owner withdrawals, tips taken out. `POST /v1/accounting/cash-movements` (branchId query, `accounting.manage`), list via `GET /v1/accounting/cash-movements?from&to`. A movement on a day that is already closed is rejected and day-close now includes the signed movement total (`cashClosing.cashMovements`) in expected cash, so the variance stays auditable. Offline re-sends are guarded by `clientRequestId` (unique).
- **Fiscal record for cash movements (Greece).** Every cash movement is written as a fiskaltrust payment-transfer receipt (`ftReceiptCase 0x4752_2000_0000_0002`) in the same database transaction as the movement: one charge item of type A "Cash transfer" (`0x4752_2000_0000_00A8`, not taxable, Rate 0) plus one cash pay item of the same signed amount — positive into the drawer, negative out. Queued as PENDING like sales and submitted by the existing myDATA cron; `MyDataReceipt.documentType = CASH_MOVEMENT`, idempotency via unique `cashMovementId`. Source: docs.fiskaltrust.cloud, Cash Drawer Movements.

**Notes**
- Frontend wiring exists (`useCashMovements` / `addCashMovement` in `use-accounting.ts`); an Accounting-page UI block for movements is intentionally not part of this change set.

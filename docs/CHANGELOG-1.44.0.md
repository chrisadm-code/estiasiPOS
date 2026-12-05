# OrderRestro 1.44.0 (draft)

**New**
- **Fiscal daily closing (fiskaltrust DailyOperations).** `closeDay` now queues a
  closing receipt (`ftReceiptCase 0x4752_2000_0000_2011`) in the same transaction
  as the cash count, so a closed day without its fiskaltrust closing cannot exist.
  The receipt carries empty charge/pay blocks. Greece accepts closing cases
  `2000`–`2013` as no-ops: no myDATA document and no MARK is created, but the
  Middleware journals and chains the receipt — which is what fiskaltrust requires
  from the POS for every queue. `sendPending` therefore treats a MARK-less answer
  as success for a `CLOSING` row and keeps failing sale/refund rows.
  Source: docs.fiskaltrust.cloud, Cash Register Integration → Closing Receipts;
  GR reference table `ftreceiptcase`.
- **Automatic daily closing backstop.** `MYDATA_AUTO_DAILY_CLOSING=true` makes a
  15-minute cron queue the previous local business day's closing after 03:00
  local, for branches that had fiscal activity that day and have no closing yet.
  Idempotent via `MyDataReceipt.cashClosingId` (unique) and a composite unique key
  `(branchId, closingDate, documentType)` that leaves NULL-day sale/refund rows
  unconstrained.

**New**
- **Monthly close with lock and snapshot.** A new Accounting tab ("Month close",
  en/el) closes a calendar month: `POST /v1/accounting/monthly-closing` writes
  `MonthlyClosing` (unique per branch + month) with the frozen P&L and cash
  figures taken from the same aggregation the P&L report shows, then locks the
  month — expenses, cash movements and refunds booked into a closed month are
  refused with a clear error, and the snapshot keeps the month's numbers
  identical even when rows underneath are corrected later. The fiskaltrust
  monthly closing receipt (`0x4752_2000_0000_2012`) is queued in the same
  transaction; fiskaltrust requires every day of the month to have a submitted
  daily closing first, and closeMonth refuses with the list of offending days
  otherwise. `GET /v1/accounting/monthly-closing` lists closed months,
  `GET /v1/accounting/monthly-closing/snapshot?month=` returns the frozen view.
- **Refund lock.** The refund path refuses refunds on bills whose business date
  falls into a closed month (cut in the restaurant's own calendar), so a closed
  month's figures can no longer change underneath its snapshot.

**Changed**
- `GET /v1/accounting/closing` returns each closed day with the state of its
  fiscal closing receipt (`fiscal.status`, `fiscal.receiptNumber`,
  `fiscal.error`), so a failed closing is visible where the cash count is.
  The Accounting page shows a status chip per day (en/el).

**Notes**
- Monthly (`...2012`) and yearly (`...2013`) closing cases are defined in the
  service but not yet queued: a month may only be closed after the days, a year
  after the months.

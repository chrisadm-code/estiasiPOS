-- Provider-independent bank QR (scan-to-pay) for Greece:
--   bankIban  — the restaurant's IBAN, encoded into an EPC/SEPA QR that every
--     Greek banking app scans. Optional: when unset the UPI/IRIS-QR method
--     still works, it just shows no QR (same pattern as upiVpa).
--   bankPayeeName — payee line of the EPC QR's Character Set block.
ALTER TABLE "restaurants"
  ADD COLUMN "bankIban" TEXT,
  ADD COLUMN "bankPayeeName" TEXT;

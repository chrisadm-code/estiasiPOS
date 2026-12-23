// EPC Mobile Payment Code (EPC069-12, "QR-Code zur Überweisung") for the
// provider-independent "scan to pay by bank app" QR: the restaurant's IBAN
// and the exact amount, scannable by every Greek banking app (an instant
// DIAS/IRIS transfer where the payer's bank offers it). Same payload as the
// server's receipt encoder — see apps/backend/src/modules/orders/bank-qr.ts.

/** RFC 4787 (ISO 11649) RF creditor reference: RF + 2 check digits + BBAN. */
export function rfCreditorReference(ref: string): string {
  const bban = ref.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 21);
  const rearranged = `${bban}RF00`;
  const numeric = rearranged
    .split("")
    .map((c) => (/[A-Z]/.test(c) ? String(c.charCodeAt(0) - 55) : c))
    .join("");
  const check = 98 - (Number(numeric) % 97);
  return `RF${String(check).padStart(2, "0")}${bban}`;
}

const MAX_NAME_LENGTH = 70;

export function buildEpcQrPayload(opts: {
  iban: string;
  name?: string | null;
  amount: number;
  reference?: string;
}): string {
  const iban = opts.iban.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$/.test(iban)) {
    throw new Error("EPC QR needs a valid IBAN");
  }
  if (!(opts.amount > 0)) {
    throw new Error("EPC QR needs a positive amount");
  }
  // Line order per EPC069-12 v2.1: tag, version, charset ("1" = UTF-8),
  // service tag, BIC (optional -> empty), payee name, IBAN, structured
  // remittance (RF), unstructured remittance, amount ("EUR12.34").
  const lines = [
    "BCD",
    "002",
    "1",
    "SCT",
    "",
    (opts.name ?? "").trim().slice(0, MAX_NAME_LENGTH),
    iban,
    opts.reference ? rfCreditorReference(opts.reference) : "",
    "",
    `EUR${opts.amount.toFixed(2)}`,
  ];
  return lines.join("\n");
}

// Provider-independent "scan to pay" QR for Greece (and any SEPA bank app):
// the EPC Mobile Payment Code (EPC069-12, "QR-Code zur Überweisung") holding
// the restaurant's IBAN and the exact amount. Every Greek banking app scans
// it and starts its own instant transfer — DIAS/IRIS where the payer's bank
// offers it — so this needs NO gateway connection and NO published IRIS QR
// format (DIAS keeps its per-transaction Commerce codes provider-side).
// Same UX slot as the UPI deep-link QR; see apps/web/lib/eps-qr.ts for the
// identical payload builder used in the browser.

/** RFC 4787 (ISO 11649) RF creditor reference: RF + 2 check digits + BBAN. */
export function rfCreditorReference(ref: string): string {
  const bban = ref
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 21);
  const rearranged = `${bban}RF00`;
  const numeric = rearranged
    .split('')
    .map((c) => (/[A-Z]/.test(c) ? String(c.charCodeAt(0) - 55) : c))
    .join('');
  const check = 98 - (Number(numeric) % 97);
  return `RF${String(check).padStart(2, '0')}${bban}`;
}

const MAX_NAME_LENGTH = 70;

/**
 * EPC QR line set (Service Tag SCT, version 002: BIC optional, so line 5
 * stays empty). Amounts must be EURxx.yy; the payload is plain text and
 * stays unescaped except for newlines, which an account name cannot carry.
 */
export function buildEpcQrPayload(opts: {
  iban: string;
  name?: string | null;
  amount: number;
  /** Unstructured remittance text / reference, truncated to 35 chars. */
  reference?: string;
}): string {
  const iban = opts.iban.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$/.test(iban)) {
    throw new Error('EPC QR needs a valid IBAN');
  }
  if (!(opts.amount > 0)) {
    throw new Error('EPC QR needs a positive amount');
  }
  // Line order per EPC069-12 v2.1: tag, version, charset("1"=UTF-8),
  // service tag, BIC (optional -> empty), payee name, IBAN, structured
  // remittance (RF), unstructured remittance, amount ("EUR12.34").
  const lines = [
    'BCD',
    '002',
    '1',
    'SCT',
    '', // BIC — optional since version 2 of the spec
    (opts.name ?? '').trim().slice(0, MAX_NAME_LENGTH),
    iban,
    opts.reference ? rfCreditorReference(opts.reference) : '',
    '', // unstructured remittance text
    `EUR${opts.amount.toFixed(2)}`,
  ];
  return lines.join('\n');
}

export interface ReceiptBankQr {
  /** EPC QR payload for the amount still due. */
  payload: string;
  amountText: string;
  payee: string | null;
}

/**
 * The "scan to pay by bank app" block for a bill that is not paid yet. Null
 * when the restaurant has no IBAN configured, when the bill is already paid,
 * or when nothing is due — mirroring upiForBill's contract.
 */
export function bankQrForBill(opts: {
  iban: string | null | undefined;
  payeeName: string | null | undefined;
  orderNumber: string;
  balanceDue: number;
  isProvisional: boolean;
  currencySymbol?: string;
}): ReceiptBankQr | null {
  const iban = opts.iban?.trim();
  if (!iban || !opts.isProvisional || !(opts.balanceDue > 0)) return null;
  return {
    payload: buildEpcQrPayload({
      iban,
      name: opts.payeeName,
      amount: opts.balanceDue,
      reference: opts.orderNumber,
    }),
    amountText: `${opts.currencySymbol ?? '€'}${opts.balanceDue.toFixed(2)}`,
    payee: opts.payeeName?.trim() || null,
  };
}

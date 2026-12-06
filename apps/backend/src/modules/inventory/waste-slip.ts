// Internal waste slip ("Απόρριψη" / disposal note) for the thermal printer.
//
// Deliberately NOT a fiscal receipt: material waste without a sale is not
// income, so nothing goes to myDATA/AADE and nothing to fiskaltrust. The slip
// must also not look like a receipt on paper — no MARK, no QR, no receipt
// number, no VAT lines — so an audit can tell at a glance that it is an
// internal stock document. It only explains why stock left the kitchen.
import { EscposWriter, type PrinterProfile } from '../orders/escpos/encoder';
import { resolveProfile } from '../orders/escpos/encoder';

export interface WasteSlipEntry {
  id: string;
  kind: string;
  enteredQuantity: string | number | bigint;
  enteredUnit: string;
  reason: string;
  note?: string | null;
  location?: string | null;
  shift?: string | null;
  occurredAt: Date | string;
  createdByName?: string | null;
  ingredient: { name: string } | null;
}

export interface WasteSlipHeader {
  branchName: string;
  userName: string;
  profile?: PrinterProfile;
  timeZone?: string;
  locale?: string;
}

const fmt = (v: string | number | bigint): string => {
  const n = Number(v);
  return Number.isFinite(n) ? String(Number(n.toFixed(3))) : String(v);
};

/** Builds the plain-text lines for one waste entry, so tests can assert wording. */
export function wasteSlipLines(
  e: WasteSlipEntry,
  f: { timeZone?: string; locale?: string },
): string[] {
  const when = new Date(e.occurredAt).toLocaleString(f.locale, {
    timeZone: f.timeZone,
  });
  const name = e.ingredient?.name ?? '?';
  const qty = `${fmt(e.enteredQuantity)} ${e.enteredUnit}`;
  const lines = [e.reason, `${name}  ${qty}`];
  if (e.location) lines.push(`Location: ${e.location}`);
  if (e.shift) lines.push(`Shift: ${e.shift}`);
  if (e.note) lines.push(`Note: ${e.note}`);
  lines.push(when);
  if (e.createdByName) lines.push(`By: ${e.createdByName}`);
  return lines;
}

/**
 * One slip can carry several waste entries (the kitchen often throws away a
 * whole tray at once). The header marks it internal in English and Greek so
 * no one mistakes it for a sales receipt.
 */
export function buildWasteSlipEscPos(
  header: WasteSlipHeader,
  entries: WasteSlipEntry[],
): Buffer {
  const profile = header.profile ?? resolveProfile();
  const w = new EscposWriter(profile);
  w.text('INTERNER BELEG', { align: 'center', bold: true, size: 'big' });
  w.text('KEIN KASSENBON · ΚΕΝΟ ΕΣΟΔΩΝ', { align: 'center' });
  w.rule('=');
  w.text(header.branchName, { align: 'center' });
  w.row('Printed by', header.userName);
  w.row(
    'Printed at',
    new Date().toLocaleString(header.locale, { timeZone: header.timeZone }),
  );
  w.rule();
  for (const e of entries) {
    for (const line of wasteSlipLines(e, {
      timeZone: header.timeZone,
      locale: header.locale,
    })) {
      w.text(line, { bold: line === e.reason });
    }
    w.rule();
  }
  w.text('Signature: ____________', { align: 'center' });
  return w.finish();
}

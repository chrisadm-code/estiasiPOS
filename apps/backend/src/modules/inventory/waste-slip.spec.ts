import {
  buildWasteSlipEscPos,
  wasteSlipLines,
  type WasteSlipEntry,
} from './waste-slip';

const entry = (over: Partial<WasteSlipEntry> = {}): WasteSlipEntry => ({
  id: 'w1',
  kind: 'INGREDIENT',
  enteredQuantity: '0.400',
  enteredUnit: 'kg',
  reason: 'SPOILED',
  note: 'Fridge broke',
  location: 'Cold room',
  shift: 'Morning',
  occurredAt: new Date('2026-12-05T10:00:00Z'),
  createdByName: 'Maria',
  ingredient: { name: 'Feta' },
  ...over,
});

describe('waste slip', () => {
  it('renders item, quantity and reason without any receipt markers', () => {
    const lines = wasteSlipLines(entry(), {});
    expect(lines).toContain('SPOILED');
    expect(
      lines.some((l) => l.startsWith('Feta') && l.includes('0.4 kg')),
    ).toBe(true);
    expect(lines.join('\n')).toContain('Fridge broke');
    expect(lines.join('\n')).toContain('Maria');
  });

  it('marks the slip as internal and free of fiscal content', () => {
    const buf = buildWasteSlipEscPos(
      { branchName: 'Center', userName: 'Nikos' },
      [entry()],
    );
    const text = buf.toString('latin1');
    expect(text).toContain('INTERNER BELEG');
    expect(text).toContain('KEIN KASSENBON');
    // fiscal markers that must never appear on a waste slip
    expect(text).not.toContain('MARK');
    expect(text).not.toContain('ΑΑΔΕ');
    expect(text).not.toMatch(/€|EUR/);
    expect(text).not.toContain('VAT');
  });

  it('supports several entries on one slip', () => {
    const buf = buildWasteSlipEscPos(
      { branchName: 'Center', userName: 'Nikos' },
      [
        entry(),
        entry({
          id: 'w2',
          reason: 'EXPIRED',
          ingredient: { name: 'Tomatoes' },
        }),
      ],
    );
    expect(buf.toString('latin1')).toContain('Tomatoes');
  });
});

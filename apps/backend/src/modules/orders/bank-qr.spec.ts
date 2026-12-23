import {
  bankQrForBill,
  buildEpcQrPayload,
  rfCreditorReference,
} from './bank-qr';

describe('rfCreditorReference', () => {
  it('computes the ISO 11649 check digits', () => {
    // ISO 11649 / ISO 7064: the ref must read 1 (mod 97) as a whole.
    const ref = rfCreditorReference('3961');
    expect(ref).toMatch(/^RF[0-9]{2}3961$/);
    expect(
      Number(
        ref.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55)),
      ) % 97,
    ).toBe(1);
  });

  it('strips separators and tolerates spaces', () => {
    expect(rfCreditorReference('OR-1234 5678')).toBe(
      rfCreditorReference('OR12345678'),
    );
  });
});

describe('buildEpcQrPayload', () => {
  it('builds the EPC line set with empty BIC and an RF reference', () => {
    const payload = buildEpcQrPayload({
      iban: 'GR16 0110 1250 0000 0001 2300 695',
      name: 'Taverna',
      amount: 21.39,
      reference: 'ORD123',
    });
    const lines = payload.split('\n');
    expect(lines[0]).toBe('BCD');
    expect(lines[1]).toBe('002');
    expect(lines[2]).toBe('1');
    expect(lines[3]).toBe('SCT');
    expect(lines[4]).toBe('');
    expect(lines[5]).toBe('Taverna');
    expect(lines[6]).toBe('GR1601101250000000012300695');
    expect(lines[7]).toBe('RF' + rfCreditorReference('ORD123').slice(2));
    expect(lines[9]).toBe('EUR21.39');
  });

  it('rejects a non-IBAN and a non-positive amount', () => {
    expect(() =>
      buildEpcQrPayload({ iban: 'taverna', amount: 5 }),
    ).toThrow();
    expect(() =>
      buildEpcQrPayload({ iban: 'GR1601101250000000012300695', amount: 0 }),
    ).toThrow();
  });
});

describe('bankQrForBill', () => {
  const base = {
    orderNumber: 'ORD-42',
    balanceDue: 34.5,
    isProvisional: true,
    currencySymbol: '€',
  };

  it('returns the QR for an open bill with a configured IBAN', () => {
    const qr = bankQrForBill({
      ...base,
      iban: 'GR1601101250000000012300695',
      payeeName: 'Taverna',
    });
    expect(qr?.payload).toContain('EUR34.50');
    expect(qr?.amountText).toBe('€34.50');
    expect(qr?.payee).toBe('Taverna');
  });

  it('is null without an IBAN, a settled bill, or nothing due', () => {
    expect(bankQrForBill({ ...base, iban: null, payeeName: 'X' })).toBeNull();
    expect(
      bankQrForBill({
        ...base,
        iban: 'GR1601101250000000012300695',
        payeeName: 'X',
        isProvisional: false,
      }),
    ).toBeNull();
    expect(
      bankQrForBill({
        ...base,
        iban: 'GR1601101250000000012300695',
        payeeName: 'X',
        balanceDue: 0,
      }),
    ).toBeNull();
  });
});

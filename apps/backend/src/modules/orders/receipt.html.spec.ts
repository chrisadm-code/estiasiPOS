import { buildReceiptHtml } from './receipt.html';

const base = {
  restaurantName: 'Bar',
  currency: 'EUR',
  branch: {
    name: 'Centro',
    address: null,
    phone: null,
    gstNumber: null,
    taxRegime: 'ES_IVA' as const,
    taxMode: 'INCLUSIVE' as const,
    taxLabel: null,
    taxId: 'B12345678',
  },
  order: {
    orderNumber: '1',
    type: 'TAKEAWAY',
    createdAt: new Date('2026-10-18T10:00:00Z'),
    table: null,
    customer: null,
    subtotal: 11,
    discountAmount: 0,
    taxAmount: 1,
    tipAmount: 0,
    loyaltyPointsRedeemed: 0,
    loyaltyDiscountAmount: 0,
    totalAmount: 11,
    items: [
      {
        nameSnapshot: 'Paella',
        quantity: 1,
        unitPriceSnapshot: 11,
        lineTotal: 11,
        taxRateSnapshot: 10,
        modifiers: [],
      },
    ],
    payments: [{ method: 'CARD', amount: 11 }],
  },
};
const verifactu = {
  url: 'https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR?nif=B12345678&numserie=T1-000001&fecha=18-10-2026&importe=11.00',
  heading: 'QR tributario:',
  legend: 'Factura verificable en la sede electrónica de la AEAT',
  short: 'VERI*FACTU',
  invoiceNumber: 'T1-000001',
};

describe('receipt HTML with VERI*FACTU', () => {
  it('draws an inline 35 mm QR with the legends on a paid receipt', () => {
    const html = buildReceiptHtml({
      ...base,
      order: { ...base.order, verifactu },
    });
    expect(html).toContain('Factura simplificada T1-000001');
    expect(html).toContain('QR tributario:');
    expect(html).toContain('<svg');
    expect(html).toContain('width="35mm"');
    expect(html).toContain('VERI*FACTU');
  });
  it('omits it without an invoice and on a provisional bill', () => {
    expect(buildReceiptHtml(base)).not.toContain('QR tributario');
    expect(
      buildReceiptHtml({
        ...base,
        order: { ...base.order, verifactu, isProvisional: true },
      }),
    ).not.toContain('QR tributario');
  });
});

// The branch's market decides separators, decimal marks and symbol placement.
// A Greek taverna run with an English UI used to print `€3,000.00`; the bill
// the guest reads must say `3.000,00 €`.
const big = {
  ...base,
  order: {
    ...base.order,
    subtotal: 3000,
    taxAmount: 300,
    totalAmount: 3000,
    items: [
      {
        nameSnapshot: 'Μουσακάς',
        quantity: 2,
        unitPriceSnapshot: 1500,
        lineTotal: 3000,
        taxRateSnapshot: 10,
        modifiers: [],
      },
    ],
    payments: [{ method: 'CASH', amount: 3000 }],
  },
};
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');

describe('receipt HTML money format follows the market, not the UI language', () => {
  it('writes 3.000,00 € with the symbol last on a Greek bill', () => {
    const html = plain(buildReceiptHtml({ ...big, country: 'GR' }));
    expect(html).toContain('3.000,00 €');
    expect(html).toContain('1.500,00 €');
    // The American grouping must be nowhere on a euro bill.
    expect(html).not.toContain('3,000.00');
  });

  it('writes German and French grouping their own way', () => {
    expect(plain(buildReceiptHtml({ ...big, country: 'DE' }))).toContain(
      '3.000,00 €',
    );
    // fr-FR groups with a narrow no-break space, normalised to a plain space.
    expect(plain(buildReceiptHtml({ ...big, country: 'FR' }))).toContain(
      '3 000,00 €',
    );
  });

  it('keeps the Indian format for an Indian branch', () => {
    const html = buildReceiptHtml({ ...big, country: 'IN' });
    expect(html).toContain('€3,000.00');
    expect(html).not.toContain('3.000,00');
  });

  it('falls back to the old format when no market is known', () => {
    // Nothing regresses for an install that never set a country.
    expect(buildReceiptHtml(big)).toContain('€3,000.00');
  });
});

describe('receipt HTML timestamp follows the market', () => {
  // The fixture order is created 2026-10-18T10:00:00Z.
  it('prints a European date order, never the US one', () => {
    const html = plain(
      buildReceiptHtml({ ...big, country: 'GR', timeZone: 'UTC' }),
    );
    expect(html).toContain('18/10/2026');
    expect(html).not.toContain('10/18/2026');
    // And no US clock suffix or seconds on a European bill.
    expect(html).not.toContain('AM');
    expect(html).not.toMatch(/18\/10\/2026,?\s*10:00:00/);
  });

  it('prints the restaurant zone, not the server zone', () => {
    // 10:00 UTC is 13:00 in Athens on 18 October: Greece is still on EEST
    // (UTC+3) until the last Sunday of the month. The point is that the zone
    // is applied at all — the server would have printed its own 10:00.
    const html = plain(
      buildReceiptHtml({
        ...big,
        country: 'GR',
        timeZone: 'Europe/Athens',
      }),
    );
    expect(html).toMatch(/18\/10\/2026,?\s*13:00/);
    expect(html).not.toMatch(/18\/10\/2026,?\s*10:00/);
  });

  it('keeps the US order for a market that writes it that way', () => {
    const html = plain(
      buildReceiptHtml({ ...big, country: 'US', timeZone: 'UTC' }),
    );
    expect(html).toContain('10/18/2026');
  });
});

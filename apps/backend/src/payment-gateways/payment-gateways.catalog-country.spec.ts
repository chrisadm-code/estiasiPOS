import type { PrismaService } from '../prisma/prisma.service';
import { PaymentGatewaysService } from './payment-gateways.service';

// A saved gateway connection records the country it was set up for. The catalog
// must not attach it to another country's list: live had stripe saved as ES and
// stripe-terminal as GR, and selecting Spain still showed "Stripe Terminal" as
// if it were already configured there.
function build(conns: { provider: string; country: string }[]) {
  const entry = {
    key: 'stripe-terminal',
    name: 'Stripe Terminal (Kartenterminal)',
    integration: 'In-person card-present payment on a Stripe reader',
    docsUrl: 'https://docs.stripe.com/terminal',
    notes: null,
    sources: [],
    countries: ['US', 'GB', 'ES', 'GR'],
    active: true,
    adapter: 'stripe-terminal',
    restaurantId: null,
    researchedAt: null,
  };
  const connection = (provider: string, country: string) => ({
    id: 'c1',
    restaurantId: 'r1',
    provider,
    country,
    enabled: true,
    mode: 'TEST' as const,
    liveConfirmedAt: null,
    liveConfirmedById: null,
    testCredentialsEnc: null,
    liveCredentialsEnc: null,
    testKeys: ['locationId'],
    liveKeys: [],
    lastError: null,
    lastTestedAt: null,
    lastTestOk: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const prisma = {
    paymentGatewayCatalogEntry: {
      findMany: jest.fn().mockResolvedValue([entry]),
    },
    paymentGatewayConnection: {
      findMany: jest
        .fn()
        .mockResolvedValue(conns.map((c) => connection(c.provider, c.country))),
    },
  } as unknown as PrismaService;

  return new PaymentGatewaysService(prisma);
}

describe('catalog — a saved connection belongs to its own country only', () => {
  it('does not attach a GR connection to the ES list', async () => {
    const svc = build([{ provider: 'stripe-terminal', country: 'GR' }]);
    const es = await svc.catalog('r1', 'es');
    expect(es.providers).toHaveLength(1);
    expect(es.providers[0].connection).toBeNull();
  });

  it('attaches it to the list of the country it was saved for', async () => {
    const svc = build([{ provider: 'stripe-terminal', country: 'GR' }]);
    const gr = await svc.catalog('r1', 'gr');
    expect(gr.providers[0].connection).not.toBeNull();
    expect(gr.providers[0].connection?.country).toBe('GR');
  });

  it('compares case-insensitively so a lowercase stored value still matches', async () => {
    const svc = build([{ provider: 'stripe-terminal', country: 'gr' }]);
    const gr = await svc.catalog('r1', 'GR');
    expect(gr.providers[0].connection).not.toBeNull();
  });

  it('keeps each provider on its own country when both exist', async () => {
    const svc = build([{ provider: 'stripe-terminal', country: 'GR' }]);
    const es = await svc.catalog('r1', 'ES');
    const gr = await svc.catalog('r1', 'GR');
    expect(es.providers[0].connection).toBeNull();
    expect(gr.providers[0].connection?.country).toBe('GR');
  });
});

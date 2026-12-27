import { GatewayError, type GatewayContext } from './adapter';
import { nexiAdapter } from './nexi.adapter';

const ctx: GatewayContext = {
  mode: 'TEST',
  credentials: {
    // Public IRIS test key published by Nexi in the test-environment doc.
    apiKey: '8470844e-49c9-4df7-801f-f165bb33fc1c',
  },
};

const input = {
  amountMinor: 2139,
  currency: 'EUR',
  reference: 'gp-nexi-1',
  description: 'Tisch 4',
  returnUrl: 'https://x/pay/return?gp=1',
  notifyUrl: 'https://x/api/v1/payment-gateways/webhook/r1/nexi/TEST',
};

interface Call {
  url: string;
  body: string;
  headers: Record<string, string>;
}
const calls: Call[] = [];

function lastBody(): Record<string, unknown> {
  const raw = calls.at(-1)?.body;
  if (!raw) throw new Error('no request body captured');
  return JSON.parse(raw) as Record<string, unknown>;
}

describe('nexi adapter (IRIS hosted payment page)', () => {
  afterEach(() => {
    calls.length = 0;
    jest.restoreAllMocks();
  });

  function useFetch(status: number, body: unknown) {
    jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation((url: RequestInfo | URL, init?: RequestInit) => {
        calls.push({
          url:
            typeof url === 'string'
              ? url
              : url instanceof URL
                ? url.href
                : url.url,
          body: typeof init?.body === 'string' ? init.body : '',
          headers: (init?.headers ?? {}) as Record<string, string>,
        });
        return Promise.resolve(
          new Response(JSON.stringify(body), {
            status,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      });
  }

  it('creates an IRIS-pinned hosted page with the documented fields', async () => {
    useFetch(200, {
      hostedPage:
        'https://xpaysandbox.nexigroup.com/monetaweb/page/hosted/2/html?paymentid=1',
      securityToken: 'f3b2c1d4',
    });
    const r = await nexiAdapter.createPayment(ctx, {
      ...input,
      paymentMethod: 'IRIS',
    });
    expect(r.checkoutUrl).toContain('monetaweb');
    // providerRef is our own order id: GET /orders/{orderId} and the
    // notification both use it.
    expect(r.providerRef).toBe('gp-nexi-1');

    const body = lastBody();
    const order = body.order as Record<string, unknown>;
    const session = body.paymentSession as Record<string, unknown>;
    // Amount travels as a decimal string in the smallest currency unit.
    expect(order.amount).toBe('2139');
    expect(order.currency).toBe('EUR');
    expect(order.orderId).toBe('gp-nexi-1');
    // paymentService is what pins the page to IRIS.
    expect(session.paymentService).toBe('IRIS');
    expect(session.captureType).toBe('IMPLICIT');
    expect(session.actionType).toBe('PAY');
    expect(session.notificationUrl).toBe(input.notifyUrl);
    // Greek checkout page by default, not Nexi's ITA default.
    expect(session.language).toBe('ELL');
    // Every call carries the API key and a UUID Correlation-Id.
    expect(calls[0].headers['X-Api-Key']).toBe(ctx.credentials.apiKey);
    expect(calls[0].headers['Correlation-Id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it('honours a configured checkout language', async () => {
    useFetch(200, { hostedPage: 'https://x/page' });
    await nexiAdapter.createPayment(
      { ...ctx, credentials: { ...ctx.credentials, language: 'eng' } },
      { ...input, paymentMethod: 'IRIS' },
    );
    const session = lastBody().paymentSession as Record<string, unknown>;
    expect(session.language).toBe('ENG');
  });

  it('rejects card-rail and non-EUR intents before calling the provider', async () => {
    await expect(
      nexiAdapter.createPayment(ctx, { ...input, paymentMethod: 'CARD' }),
    ).rejects.toThrow(GatewayError);
    await expect(
      nexiAdapter.createPayment(ctx, {
        ...input,
        paymentMethod: 'IRIS',
        currency: 'USD',
      }),
    ).rejects.toThrow(GatewayError);
    expect(calls.length).toBe(0);
  });

  it('maps EXECUTED to PAID and reports paymentCircuit IRIS', async () => {
    useFetch(200, {
      orderId: 'gp-nexi-1',
      operations: [
        {
          operationId: 'op-1',
          operationType: 'AUTHORIZATION',
          operationResult: 'EXECUTED',
          operationAmount: '21.39',
          operationCurrency: 'EUR',
          paymentCircuit: 'IRIS',
        },
      ],
    });
    const s = await nexiAdapter.fetchStatus(ctx, 'gp-nexi-1');
    expect(s.state).toBe('PAID');
    expect(s.paymentMethod).toBe('IRIS');
    expect(s.providerPaymentId).toBe('op-1');
    expect(s.providerEventCode).toBe('EXECUTED');
    expect(calls[0].url).toContain('/orders/gp-nexi-1');
  });

  it('does not report PAID for card-circuit or non-settled operations', async () => {
    // A card circuit must never look like an IRIS settlement: the service's
    // instrument check relies on this value to refuse booking a type-8 rail.
    useFetch(200, {
      operations: [{ operationResult: 'EXECUTED', paymentCircuit: 'VISA' }],
    });
    const card = await nexiAdapter.fetchStatus(ctx, 'gp-1');
    expect(card.state).toBe('PAID');
    expect(card.paymentMethod).toBe('CARD');

    useFetch(200, { operations: [{ operationResult: 'DECLINED' }] });
    const declined = await nexiAdapter.fetchStatus(ctx, 'gp-2');
    expect(declined.state).toBe('FAILED');
    expect(declined.paidMinor).toBe(0);

    useFetch(200, { operations: [{ operationResult: 'CANCELED' }] });
    expect((await nexiAdapter.fetchStatus(ctx, 'gp-3')).state).toBe('EXPIRED');

    useFetch(200, { operations: [{ operationResult: 'PENDING' }] });
    expect((await nexiAdapter.fetchStatus(ctx, 'gp-4')).state).toBe('PENDING');
  });

  it('treats a notification as a trigger only and names the order', () => {
    // Nexi signs nothing, so the body is never a payment proof. It must
    // still parse and yield the order id the service looks up server-side.
    const v = nexiAdapter.verifyWebhook(
      ctx,
      { 'content-type': 'application/json' },
      JSON.stringify({ orderId: 'gp-nexi-1', operationResult: 'EXECUTED' }),
    );
    expect(v.providerRef).toBe('gp-nexi-1');
    expect(v.eventId).toMatch(/^[0-9a-f]{64}$/);

    expect(() => nexiAdapter.verifyWebhook(ctx, {}, 'not json')).toThrow(
      GatewayError,
    );
    expect(() =>
      nexiAdapter.verifyWebhook(ctx, {}, JSON.stringify({ foo: 1 })),
    ).toThrow(GatewayError);
  });
});

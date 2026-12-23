import { createHmac } from 'crypto';
import { GatewayError, type GatewayContext } from './adapter';
import { adyenAdapter } from './adyen.adapter';

const ctx: GatewayContext = {
  mode: 'TEST',
  credentials: {
    apiKey: 'test-api-key',
    merchantAccount: 'GreekMerchant',
    webhookSecret:
      'A1B2C3D4E5F60718293A4B5C6D7E8F90123456789ABCDEF0123456789ABCDEF',
  },
};

const input = {
  amountMinor: 2139,
  currency: 'EUR',
  reference: 'gp-42',
  description: 'Tisch 4',
  returnUrl: 'https://x/return',
  notifyUrl: 'https://x/notify',
};

interface Call {
  url: string;
  body: string;
  headers: Record<string, string>;
}
const calls: Call[] = [];

/** The JSON body the adapter sent, typed so the assertions stay checked. */
function lastBody(): Record<string, unknown> {
  const raw = calls.at(-1)?.body;
  if (!raw) throw new Error('no request body captured');
  return JSON.parse(raw) as Record<string, unknown>;
}

describe('adyen adapter (IRIS payment link)', () => {
  afterEach(() => {
    calls.length = 0;
    jest.restoreAllMocks();
  });

  function useFetch(status: number, body: unknown) {
    jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation((url: RequestInfo | URL, init?: RequestInit) => {
        calls.push({
          // gatewayFetch passes a plain string; the Request/URL branches keep
          // the extraction explicit instead of relying on object coercion.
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

  it('creates an IRIS-pinned payment link and returns its URL', async () => {
    useFetch(200, {
      id: 'PL-1',
      status: 'active',
      url: 'https://pay.adyen.com/PL/PL-1',
      amount: { value: 2139, currency: 'EUR' },
    });
    const r = await adyenAdapter.createPayment(ctx, {
      ...input,
      paymentMethod: 'IRIS',
    });
    expect(r.providerRef).toBe('PL-1');
    expect(r.checkoutUrl).toBe('https://pay.adyen.com/PL/PL-1');
    const body = lastBody();
    // The link can only settle as IRIS: the pin is what makes the settled
    // instrument provable without per-transaction data.
    expect(body.allowedPaymentMethods).toEqual(['iris']);
    expect(body.amount).toEqual({ value: 2139, currency: 'EUR' });
    expect(body.reference).toBe('gp-42');
    // Idempotent create: a retry reuses the link, never creates a second one.
    expect(calls[0].headers['Idempotency-Key']).toBe('gp-42');
  });

  it('rejects non-EUR and card-rail intents', async () => {
    await expect(
      adyenAdapter.createPayment(ctx, { ...input, paymentMethod: 'CARD' }),
    ).rejects.toThrow(GatewayError);
    await expect(
      adyenAdapter.createPayment(ctx, {
        ...input,
        paymentMethod: 'IRIS',
        currency: 'USD',
      }),
    ).rejects.toThrow(GatewayError);
    expect(calls.length).toBe(0);
  });

  it('maps link statuses to remote states', async () => {
    useFetch(200, {
      id: 'PL-1',
      status: 'authorised',
      amount: { value: 2139, currency: 'EUR' },
    });
    const paid = await adyenAdapter.fetchStatus(ctx, 'PL-1');
    expect(paid.state).toBe('PAID');
    expect(paid.paidMinor).toBe(2139);
    expect(paid.paymentMethod).toBe('IRIS');
    expect(calls[0].url).toContain('/paymentLinks/PL-1');

    useFetch(200, {
      id: 'PL-2',
      status: 'expired',
      amount: { value: 99, currency: 'EUR' },
    });
    const expired = await adyenAdapter.fetchStatus(ctx, 'PL-2');
    expect(expired.state).toBe('EXPIRED');
    expect(expired.paidMinor).toBe(0);
  });

  it('verifies the 8-field webhook HMAC and exposes the link reference', () => {
    const item = {
      pspReference: 'T9XQ2K3M',
      originalReference: 'PL-1',
      merchantAccountCode: 'GreekMerchant',
      merchantReference: 'gp-42',
      amount: { value: 2139, currency: 'EUR' },
      eventCode: 'AUTHORISATION',
      success: 'true',
    };
    // Adyen's verifier signs pspReference:originalReference:merchantAccountCode:
    // merchantReference:amount.value:amount.currency:eventCode:success.
    const dataToSign =
      'T9XQ2K3M:PL-1:GreekMerchant:gp-42:2139:EUR:AUTHORISATION:true';
    const sig = createHmac(
      'sha256',
      Buffer.from(ctx.credentials.webhookSecret, 'hex'),
    )
      .update(dataToSign, 'utf8')
      .digest('base64');
    const payload = JSON.stringify({
      notificationItems: [{ NotificationRequestItem: item }],
    });
    const verified = adyenAdapter.verifyWebhook(
      ctx,
      { 'adyen-signature': sig },
      payload,
    );
    expect(verified.providerRef).toBe('PL-1');
    expect(verified.eventId).toBeTruthy();

    expect(() =>
      adyenAdapter.verifyWebhook(ctx, { 'adyen-signature': 'bad' }, payload),
    ).toThrow(GatewayError);
    expect(() =>
      adyenAdapter.verifyWebhook(ctx, {}, JSON.stringify({})),
    ).toThrow(GatewayError);
  });
});

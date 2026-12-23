import {
  GatewayError,
  type GatewayContext,
} from './adapter';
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

const fetchCalls: { url: string; init?: RequestInit }[] = [];
// global fetch is replaced per test below via the shared gatewayFetch.

describe('adyen adapter (IRIS payment link)', () => {
  afterEach(() => {
    fetchCalls.length = 0;
    jest.restoreAllMocks();
  });

  function useFetch(response: { status: number; body: unknown }) {
    jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (url, init) => {
        fetchCalls.push({ url: String(url), init });
        return new Response(JSON.stringify(response.body), {
          status: response.status,
          headers: { 'Content-Type': 'application/json' },
        });
      });
  }

  it('creates an IRIS-pinned payment link and returns its URL', async () => {
    useFetch({
      status: 200,
      body: {
        id: 'PL-1',
        status: 'active',
        url: 'https://pay.adyen.com/PL/PL-1',
        amount: { value: 2139, currency: 'EUR' },
      },
    });
    const r = await adyenAdapter.createPayment(ctx, {
      ...input,
      paymentMethod: 'IRIS',
    });
    expect(r.providerRef).toBe('PL-1');
    expect(r.checkoutUrl).toBe('https://pay.adyen.com/PL/PL-1');
    const body = JSON.parse(String(fetchCalls[0].init?.body));
    // The link can only settle as IRIS: the pin is what makes the
    // settled instrument provable without per-transaction data.
    expect(body.allowedPaymentMethods).toEqual(['iris']);
    expect(body.amount).toEqual({ value: 2139, currency: 'EUR' });
    expect(body.reference).toBe('gp-42');
    // Idempotent create: a retry reuses the link, never creates a second one.
    expect((fetchCalls[0].init?.headers as Record<string, string>)['Idempotency-Key']).toBe('gp-42');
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
    expect(fetchCalls.length).toBe(0);
  });

  it('maps link statuses to remote states', async () => {
    useFetch({
      status: 200,
      body: {
        id: 'PL-1',
        status: 'authorised',
        amount: { value: 2139, currency: 'EUR' },
      },
    });
    const paid = await adyenAdapter.fetchStatus(ctx, 'PL-1');
    expect(paid.state).toBe('PAID');
    expect(paid.paidMinor).toBe(2139);
    expect(paid.paymentMethod).toBe('IRIS');
    expect(fetchCalls[0].url).toContain('/paymentLinks/PL-1');

    useFetch({
      status: 200,
      body: { id: 'PL-2', status: 'expired', amount: { value: 99, currency: 'EUR' } },
    });
    const expired = await adyenAdapter.fetchStatus(ctx, 'PL-2');
    expect(expired.state).toBe('EXPIRED');
    expect(expired.paidMinor).toBe(0);
  });

  it('verifies the 8-field webhook HMAC and exposes the link reference', async () => {
    const { createHmac } = jest.requireActual('crypto') as typeof import('crypto');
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
    const sig = createHmac('sha256', Buffer.from(ctx.credentials.webhookSecret, 'hex'))
      .update(dataToSign, 'utf8')
      .digest('base64');
    const verified = adyenAdapter.verifyWebhook(
      ctx,
      { 'adyen-signature': sig },
      JSON.stringify({ notificationItems: [{ NotificationRequestItem: item }] }),
    );
    expect(verified.providerRef).toBe('PL-1');
    expect(verified.eventId).toBeTruthy();

    expect(() =>
      adyenAdapter.verifyWebhook(
        ctx,
        { 'adyen-signature': 'bad' },
        JSON.stringify({ notificationItems: [{ NotificationRequestItem: item }] }),
      ),
    ).toThrow(GatewayError);
    expect(() =>
      adyenAdapter.verifyWebhook(ctx, {}, JSON.stringify({})),
    ).toThrow(GatewayError);
  });
});

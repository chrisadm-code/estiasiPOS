/* eslint-disable @typescript-eslint/no-base-to-string */
import { createHash, createHmac } from 'crypto';
import { stripeTerminalAdapter } from './adapters/stripe-terminal.adapter';
import { getAdapter } from './adapters/registry';
import { BUILTIN_CATALOG } from './catalog-data';

const hex = (k: string, d: string) =>
  createHmac('sha256', k).update(d).digest('hex');

const ctx = (creds: Record<string, string> = {}) => ({
  mode: 'TEST' as const,
  credentials: { secretKey: 'sk_test_x', ...creds },
});

const ok = (body: unknown) =>
  jest
    .spyOn(global, 'fetch')
    .mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }));

afterEach(() => jest.restoreAllMocks());

describe('stripe-terminal adapter', () => {
  it('is registered under its catalog key', () => {
    expect(getAdapter('stripe-terminal')).toBe(stripeTerminalAdapter);
    for (const e of BUILTIN_CATALOG) {
      if (e.adapter) expect(getAdapter(e.adapter)).not.toBeNull();
    }
  });

  it('hands out a connection token for the POS browser', async () => {
    const f = ok({ secret: 'ct_test_1' });
    const t = await stripeTerminalAdapter.cardPresentConnectionToken!(ctx());
    expect(t).toEqual({ secret: 'ct_test_1' });
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://api.stripe.com/v1/terminal/reader_connections/connection_tokens',
    );
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer sk_test_x',
    );
  });

  it('creates a card_present PaymentIntent with idempotency key, no checkout URL', async () => {
    const f = ok({ id: 'pi_1', status: 'requires_payment_method' });
    const r = await stripeTerminalAdapter.createPayment(ctx(), {
      amountMinor: 1990,
      currency: 'EUR',
      reference: 'gp1',
      description: 'EstiasiPOS - order 12',
      returnUrl: 'https://x/return',
      notifyUrl: 'https://x/webhook',
    });
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.stripe.com/v1/payment_intents');
    expect(init.method).toBe('POST');
    const body = String(init.body);
    expect(body).toContain('amount=1990');
    expect(body).toContain('currency=eur');
    expect(body).toContain('payment_method_types%5B%5D=card_present');
    expect(body).toContain('capture_method=automatic');
    expect(body).toContain('metadata%5BgatewayPaymentId%5D=gp1');
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBe(
      'gp1',
    );
    expect(r).toEqual({ providerRef: 'pi_1', checkoutUrl: null });
  });

  it('fetchStatus maps succeeded+captured to PAID with the paid amount', async () => {
    ok({
      id: 'pi_1',
      status: 'succeeded',
      amount: 1990,
      amount_received: 1990,
      currency: 'eur',
      metadata: { gatewayPaymentId: 'gp1' },
    });
    const s = await stripeTerminalAdapter.fetchStatus(ctx(), 'pi_1');
    expect(s).toEqual({
      state: 'PAID',
      paidMinor: 1990,
      requestedMinor: 1990,
      currency: 'EUR',
      reference: 'gp1',
      providerPaymentId: 'pi_1',
    });
  });

  it('fetchStatus maps in-flight and failed states without claiming money', async () => {
    ok({
      id: 'pi_2',
      status: 'requires_capture',
      amount: 1990,
      amount_received: 0,
      currency: 'eur',
    });
    expect((await stripeTerminalAdapter.fetchStatus(ctx(), 'pi_2')).state).toBe(
      'PENDING',
    );

    ok({
      id: 'pi_3',
      status: 'canceled',
      amount: 1990,
      amount_received: 0,
      currency: 'eur',
    });
    const s = await stripeTerminalAdapter.fetchStatus(ctx(), 'pi_3');
    expect(s.state).toBe('EXPIRED');
    expect(s.paidMinor).toBe(0);
  });

  it('a succeeded intent without captured money is still PENDING', async () => {
    ok({
      id: 'pi_4',
      status: 'succeeded',
      amount: 1990,
      amount_received: 0,
      currency: 'eur',
    });
    const s = await stripeTerminalAdapter.fetchStatus(ctx(), 'pi_4');
    expect(s.state).toBe('PENDING');
    expect(s.paidMinor).toBe(0);
  });

  it('refund: same contract as the checkout adapter (intent + integer amount + key)', async () => {
    const f = ok({ id: 're_1', status: 'succeeded' });
    const r = await stripeTerminalAdapter.refund!(
      ctx({ secretKey: 'sk_live_x' }),
      {
        providerPaymentId: 'pi_9',
        amountMinor: 5000,
        currency: 'USD',
        reference: 'gr1',
      },
    );
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.stripe.com/v1/refunds');
    expect(String(init.body)).toContain('payment_intent=pi_9');
    expect(String(init.body)).toContain('amount=5000');
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBe(
      'refund-gr1',
    );
    expect(r).toEqual({ providerRefundId: 're_1', state: 'DONE' });
  });

  it('a failed provider refund is a definite rejection', async () => {
    ok({ id: 're_2', status: 'failed' });
    await expect(
      stripeTerminalAdapter.refund!(ctx(), {
        providerPaymentId: 'pi',
        amountMinor: 1,
        currency: 'USD',
        reference: 'g',
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  describe('webhook verification', () => {
    const secret = 'whsec_test_secret';
    const wctx = {
      mode: 'TEST' as const,
      credentials: { webhookSecret: secret },
    };
    const body = JSON.stringify({
      id: 'evt_1',
      type: 'payment_intent.succeeded',
      data: { object: { object: 'payment_intent', id: 'pi_1' } },
    });
    const sign = (t: number, b = body, s = secret) =>
      `t=${t},v1=${hex(s, `${t}.${b}`)},v0=deadbeef`;
    const now = () => Math.floor(Date.now() / 1000);

    it('accepts a valid signature and names the payment intent', () => {
      const r = stripeTerminalAdapter.verifyWebhook(
        wctx,
        { 'stripe-signature': sign(now()) },
        body,
      );
      expect(r).toEqual({ eventId: 'evt_1', providerRef: 'pi_1' });
    });
    it('rejects a tampered body, wrong secret, stale timestamp, missing header, v0-only', () => {
      expect(() =>
        stripeTerminalAdapter.verifyWebhook(
          wctx,
          { 'stripe-signature': sign(now()) },
          body + ' ',
        ),
      ).toThrow();
      expect(() =>
        stripeTerminalAdapter.verifyWebhook(
          wctx,
          { 'stripe-signature': sign(now(), body, 'whsec_other') },
          body,
        ),
      ).toThrow();
      expect(() =>
        stripeTerminalAdapter.verifyWebhook(
          wctx,
          { 'stripe-signature': sign(now() - 60_000) },
          body,
        ),
      ).toThrow();
      expect(() =>
        stripeTerminalAdapter.verifyWebhook(wctx, {}, body),
      ).toThrow();
      expect(() =>
        stripeTerminalAdapter.verifyWebhook(
          wctx,
          { 'stripe-signature': `t=${now()},v0=deadbeef` },
          body,
        ),
      ).toThrow();
    });
    it('ignores events not about a payment intent', () => {
      const other = JSON.stringify({
        id: 'evt_2',
        type: 'reader.updated',
        data: { object: { object: 'terminal.reader', id: 'tmr_1' } },
      });
      const t = Math.floor(Date.now() / 1000);
      const r = stripeTerminalAdapter.verifyWebhook(
        wctx,
        {
          'stripe-signature': `t=${t},v1=${hex(secret, `${t}.${other}`)}`,
        },
        other,
      );
      expect(r.providerRef).toBeNull();
    });
    it('falls back to a body hash when the event has no id', () => {
      const noId = JSON.stringify({
        type: 'payment_intent.succeeded',
        data: { object: { object: 'payment_intent', id: 'pi_1' } },
      });
      const t = Math.floor(Date.now() / 1000);
      const r = stripeTerminalAdapter.verifyWebhook(
        wctx,
        {
          'stripe-signature': `t=${t},v1=${hex(secret, `${t}.${noId}`)}`,
        },
        noId,
      );
      expect(r.eventId).toBe(createHash('sha256').update(noId).digest('hex'));
    });
  });

  it('validates key shape like the checkout adapter', () => {
    const secretField = stripeTerminalAdapter.fields.find(
      (f) => f.key === 'secretKey',
    );
    const validate = secretField?.validate;
    if (!validate) throw new Error('secretKey must validate');
    expect(validate('sk_test_x', 'TEST')).toBeNull();
    expect(validate('sk_live_x', 'LIVE')).toBeNull();
    expect(validate('whsec_x', 'TEST')).toMatch(/secret or restricted/);
    expect(validate('sk_test_x', 'LIVE')).toMatch(/live/);
  });
});

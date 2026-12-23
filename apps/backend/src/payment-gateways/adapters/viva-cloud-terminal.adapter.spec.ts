import { vivaCloudTerminalAdapter } from './viva-cloud-terminal.adapter';

// The Cloud Terminal adapter is the server-driven counterpart to the
// App-to-App deep link. These tests pin the two things that were established
// against the live demo API on 2026-12-23:
//   1. the request shapes from the published OpenAPI document
//      (/ecr/v1/..., camelCase, tipAmount required even when 0), and
//   2. the state mapping from SessionOut.eventId, where 1100 means "still
//      processing" and 0 with success means paid.
// The token cache is keyed by mode+clientId+secret length and survives between
// tests, so every test uses a unique clientId — otherwise a cached token skips
// the mocked token call and every subsequent mock lands on the wrong URL.

describe('viva cloud terminal adapter', () => {
  const ctx = (creds: Record<string, string> = {}) => ({
    mode: 'TEST' as const,
    credentials: { clientId: 'id', clientSecret: 'secret', ...creds },
  });

  let fetchSpy: jest.SpyInstance<
    Promise<Response>,
    [RequestInfo | URL, RequestInit?]
  >;
  const reply = (body: unknown, status = 200) =>
    Promise.resolve({
      ok: status >= 200 && status < 300,
      status,
      text: () => Promise.resolve(JSON.stringify(body)),
    } as Response);
  /** Empty body: the documented success shape of transactions:sale. */
  const emptyReply = () =>
    Promise.resolve({
      ok: true,
      status: 200,
      text: () => Promise.resolve(''),
    } as Response);

  let seq = 0;
  /** Fresh credentials per test so the module token cache cannot interfere. */
  const freshCtx = (creds: Record<string, string> = {}) =>
    ctx({ clientId: `ct-${++seq}`, ...creds });

  /**
   * The JSON body of one recorded fetch call. RequestInit.body is optional and
   * may be a Blob/URLSearchParams, so it is narrowed instead of stringified
   * blindly — the adapter always sends a string, and a test that silently
   * parsed "[object Object]" would assert nothing.
   */
  const bodyOf = (callIndex: number): Record<string, unknown> => {
    const init = fetchSpy.mock.calls[callIndex][1];
    const raw: unknown = init?.body;
    if (typeof raw !== 'string') {
      throw new Error(
        `fetch call ${callIndex} did not send a string body (${typeof raw})`,
      );
    }
    return JSON.parse(raw) as Record<string, unknown>;
  };

  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch');
  });
  afterEach(() => {
    fetchSpy.mockRestore();
  });

  describe('declaration', () => {
    it('has no hosted checkout: there is no guest-facing page to open', () => {
      expect(vivaCloudTerminalAdapter.hostedCheckout).toBe(false);
    });

    it('rejects webhooks because the signature scheme is undocumented', () => {
      expect(() =>
        vivaCloudTerminalAdapter.verifyWebhook(ctx(), {}, '{}'),
      ).toThrow(/nicht dokumentiert/);
    });

    it('names the POS credential pair, not the Smart Checkout pair', () => {
      const help = vivaCloudTerminalAdapter.fields
        .map((f) => f.help ?? '')
        .join(' ');
      expect(help).toMatch(/POS APIs Credentials/);
      expect(help).toMatch(/Smart Checkout/);
    });
  });

  describe('testConnection', () => {
    it('lists the active terminals and reports their ids', async () => {
      fetchSpy
        .mockReturnValueOnce(reply({ access_token: 'tok', expires_in: 3600 }))
        .mockReturnValueOnce(
          reply([{ terminalId: '16000010' }, { terminalId: '16000011' }]),
        );
      const out = await vivaCloudTerminalAdapter.testConnection(freshCtx());
      expect(out.ok).toBe(true);
      expect(out.message).toContain('16000010');
      expect(out.message).toContain('2 aktive');
      // Devices are searched with the POS bearer token, camelCase body.
      const [url, init] = fetchSpy.mock.calls[1] as [string, RequestInit];
      expect(url).toBe(
        'https://demo-api.vivapayments.com/ecr/v1/devices:search',
      );
      expect(init.body).toBe(JSON.stringify({ statusId: 1 }));
      expect((init.headers as Record<string, string>).Authorization).toBe(
        'Bearer tok',
      );
    });

    it('stays ok but says no terminal is registered', async () => {
      fetchSpy
        .mockReturnValueOnce(reply({ access_token: 'tok' }))
        .mockReturnValueOnce(reply([]));
      const out = await vivaCloudTerminalAdapter.testConnection(freshCtx());
      expect(out.ok).toBe(true);
      expect(out.message).toMatch(/kein aktives Terminal/);
    });

    it('reports a rejected credential pair as the provider message', async () => {
      // This is the 401 the Smart Checkout credentials produce on /ecr/v1/*.
      fetchSpy.mockReturnValueOnce(
        reply({ detail: 'Could not validate credentials' }, 401),
      );
      const out = await vivaCloudTerminalAdapter.testConnection(freshCtx());
      expect(out.ok).toBe(false);
      expect(out.message).toMatch(/Could not validate credentials/);
      expect(out.message).not.toMatch(/could not be reached/);
    });
  });

  describe('createPayment', () => {
    it('dispatches an IRIS sale and keeps providerRef = our session id', async () => {
      fetchSpy
        .mockReturnValueOnce(reply({ access_token: 'tok' }))
        .mockReturnValueOnce(reply([{ terminalId: 'T1' }])) // devices
        .mockReturnValueOnce(emptyReply()); // sale

      const r = await vivaCloudTerminalAdapter.createPayment(freshCtx(), {
        amountMinor: 734,
        currency: 'EUR',
        reference: 'gp_iris',
        description: 'Taverna - order 42',
        returnUrl: 'https://x/pay/return?gp=gp_iris',
        notifyUrl: 'https://x/wh',
        paymentMethod: 'IRIS',
      });

      expect(r.providerRef).toBe('gp_iris');
      expect(r.checkoutUrl).toBeNull();

      const [url] = fetchSpy.mock.calls[2];
      expect(url).toBe(
        'https://demo-api.vivapayments.com/ecr/v1/transactions:sale',
      );
      const body = bodyOf(2);
      expect(body).toMatchObject({
        sessionId: 'gp_iris',
        terminalId: 'T1',
        amount: 734,
        currencyCode: '978',
        merchantReference: 'gp_iris',
        tipAmount: 0,
        // Lowercase: the OpenAPI document's only occurrence is "iris" and
        // has no enum, so the wrong casing silently reaches the terminal
        // (observed 2026-12-23: eventId 1073, "Transaction not supported by
        // user", 0 EUR shown on the device).
        paymentMethod: 'iris',
      });
    });

    it('omits paymentMethod for a card sale so the guest chooses', async () => {
      fetchSpy
        .mockReturnValueOnce(reply({ access_token: 'tok' }))
        .mockReturnValueOnce(reply([{ terminalId: 'T1' }]))
        .mockReturnValueOnce(emptyReply());

      await vivaCloudTerminalAdapter.createPayment(freshCtx(), {
        amountMinor: 1250,
        currency: 'EUR',
        reference: 'gp_card',
        description: 'x',
        returnUrl: 'https://x/r',
        notifyUrl: 'https://x/n',
        paymentMethod: 'CARD',
      });

      const body = bodyOf(2);
      expect(body.paymentMethod).toBeUndefined();
    });

    it('uses a pinned terminalId without searching devices', async () => {
      fetchSpy
        .mockReturnValueOnce(reply({ access_token: 'tok' }))
        .mockReturnValueOnce(emptyReply());

      await vivaCloudTerminalAdapter.createPayment(
        freshCtx({ terminalId: 'PINNED-1' }),
        {
          amountMinor: 100,
          currency: 'EUR',
          reference: 'gp_p',
          description: 'x',
          returnUrl: 'https://x/r',
          notifyUrl: 'https://x/n',
        },
      );

      expect(fetchSpy.mock.calls).toHaveLength(2);
      expect(fetchSpy.mock.calls[1][0]).toBe(
        'https://demo-api.vivapayments.com/ecr/v1/transactions:sale',
      );
      const body = bodyOf(1);
      expect(body.terminalId).toBe('PINNED-1');
      expect(body.cashRegisterId).toBe('POS1');
    });

    it('sends a configured cashRegisterId', async () => {
      fetchSpy
        .mockReturnValueOnce(reply({ access_token: 'tok' }))
        .mockReturnValueOnce(emptyReply());

      await vivaCloudTerminalAdapter.createPayment(
        freshCtx({ terminalId: 'T1', cashRegisterId: 'KASSE-2' }),
        {
          amountMinor: 100,
          currency: 'EUR',
          reference: 'gp_cr',
          description: 'x',
          returnUrl: 'https://x/r',
          notifyUrl: 'https://x/n',
        },
      );
      const body = bodyOf(1);
      expect(body.cashRegisterId).toBe('KASSE-2');
    });

    it('fails loudly when the merchant has no active terminal', async () => {
      fetchSpy
        .mockReturnValueOnce(reply({ access_token: 'tok' }))
        .mockReturnValueOnce(reply([]));

      await expect(
        vivaCloudTerminalAdapter.createPayment(freshCtx(), {
          amountMinor: 100,
          currency: 'EUR',
          reference: 'gp_nt',
          description: 'x',
          returnUrl: 'https://x/r',
          notifyUrl: 'https://x/n',
        }),
      ).rejects.toThrow(/kein aktives Terminal/);
    });

    it('rejects a currency without an ISO 4217 number', async () => {
      await expect(
        vivaCloudTerminalAdapter.createPayment(freshCtx({ terminalId: 'T1' }), {
          amountMinor: 100,
          currency: 'XYZ',
          reference: 'gp_cur',
          description: 'x',
          returnUrl: 'https://x/r',
          notifyUrl: 'https://x/n',
        }),
      ).rejects.toThrow(/ISO-4217/);
    });

    it('rejects a non-positive amount before calling anything', async () => {
      await expect(
        vivaCloudTerminalAdapter.createPayment(freshCtx({ terminalId: 'T1' }), {
          amountMinor: 0,
          currency: 'EUR',
          reference: 'gp_zero',
          description: 'x',
          returnUrl: 'https://x/r',
          notifyUrl: 'https://x/n',
        }),
      ).rejects.toThrow(/positiver Integer/);
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('fetchStatus', () => {
    const session = (over: Record<string, unknown> = {}) => ({
      sessionId: 'gp_1',
      terminalId: 'T1',
      cashRegisterId: 'POS1',
      amount: 734,
      currencyCode: '978',
      merchantReference: 'gp_1',
      success: true,
      eventId: 0,
      transactionId: 'TRX-1',
      bankId: 'NET_IRIS',
      ...over,
    });

    it('maps eventId 0 + success to PAID and reads the IRIS rail', async () => {
      fetchSpy
        .mockReturnValueOnce(reply({ access_token: 'tok' }))
        .mockReturnValueOnce(reply(session()));

      const s = await vivaCloudTerminalAdapter.fetchStatus(freshCtx(), 'gp_1');
      expect(s.state).toBe('PAID');
      expect(s.paymentMethod).toBe('IRIS');
      expect(s.paidMinor).toBe(734);
      expect(s.currency).toBe('EUR');
      expect(s.reference).toBe('gp_1');
      expect(s.providerPaymentId).toBe('TRX-1');
      expect(fetchSpy.mock.calls[1][0]).toBe(
        'https://demo-api.vivapayments.com/ecr/v1/sessions/gp_1',
      );
    });

    it('maps a card bankId to the CARD rail', async () => {
      fetchSpy
        .mockReturnValueOnce(reply({ access_token: 'tok' }))
        .mockReturnValueOnce(reply(session({ bankId: 'VISA' })));
      const s = await vivaCloudTerminalAdapter.fetchStatus(freshCtx(), 'gp_1');
      expect(s.paymentMethod).toBe('CARD');
    });

    it('keeps polling while eventId is 1100', async () => {
      fetchSpy
        .mockReturnValueOnce(reply({ access_token: 'tok' }))
        .mockReturnValueOnce(
          reply(
            session({ eventId: 1100, success: false, transactionId: null }),
          ),
        );
      const s = await vivaCloudTerminalAdapter.fetchStatus(freshCtx(), 'gp_1');
      expect(s.state).toBe('PENDING');
    });

    it('treats HTTP 202 "being processed" as PENDING, never as a rejection', async () => {
      // Real provider response observed 2026-12-23: 202 is a 2xx, so it passes
      // the fetch guard and the body has NO eventId. Regression: this used to
      // reach the FAILED branch as "eventId=undefined".
      fetchSpy
        .mockReturnValueOnce(reply({ access_token: 'tok' }))
        .mockReturnValueOnce(
          reply({ detail: 'The session is being processed' }, 202),
        );
      const s = await vivaCloudTerminalAdapter.fetchStatus(freshCtx(), 'gp_1');
      expect(s.state).toBe('PENDING');
      expect(s.paidMinor).toBe(0);
      expect(s.providerMessage).toBe('The session is being processed');
    });

    it('passes the provider wording through on 1100 "request in progress"', async () => {
      fetchSpy
        .mockReturnValueOnce(reply({ access_token: 'tok' }))
        .mockReturnValueOnce(
          reply(
            session({
              eventId: 1100,
              success: false,
              transactionId: null,
              message: 'There is already a request in progress',
            }),
          ),
        );
      const s = await vivaCloudTerminalAdapter.fetchStatus(freshCtx(), 'gp_1');
      expect(s.state).toBe('PENDING');
      expect(s.providerEventCode).toBe('1100');
      expect(s.providerMessage).toBe('There is already a request in progress');
    });

    it('records the raw eventId on a decline so an unknown code is evidence', async () => {
      fetchSpy
        .mockReturnValueOnce(reply({ access_token: 'tok' }))
        .mockReturnValueOnce(
          reply(
            session({
              eventId: 1073,
              success: false,
              transactionId: null,
              message: 'Transaction not supported by user',
            }),
          ),
        );
      const s = await vivaCloudTerminalAdapter.fetchStatus(freshCtx(), 'gp_1');
      expect(s.state).toBe('FAILED');
      expect(s.providerEventCode).toBe('1073');
      expect(s.providerMessage).toBe('Transaction not supported by user');
    });

    it('treats a 404 as PENDING: the terminal has not picked it up yet', async () => {
      fetchSpy
        .mockReturnValueOnce(reply({ access_token: 'tok' }))
        .mockReturnValueOnce(reply({ detail: 'Not found' }, 404));
      const s = await vivaCloudTerminalAdapter.fetchStatus(freshCtx(), 'gp_1');
      expect(s.state).toBe('PENDING');
    });

    it('maps a decline to FAILED', async () => {
      fetchSpy
        .mockReturnValueOnce(reply({ access_token: 'tok' }))
        .mockReturnValueOnce(
          reply(
            session({
              eventId: 1006,
              success: false,
              transactionId: null,
              message: 'Declined',
            }),
          ),
        );
      const s = await vivaCloudTerminalAdapter.fetchStatus(freshCtx(), 'gp_1');
      expect(s.state).toBe('FAILED');
      expect(s.paidMinor).toBe(0);
    });

    it('maps a terminal timeout and an abort to EXPIRED', async () => {
      for (const eventId of [1003, 1016]) {
        fetchSpy
          .mockReturnValueOnce(reply({ access_token: 'tok' }))
          .mockReturnValueOnce(
            reply(session({ eventId, success: false, transactionId: null })),
          );
        const s = await vivaCloudTerminalAdapter.fetchStatus(
          freshCtx(),
          'gp_1',
        );
        expect(s.state).toBe('EXPIRED');
      }
    });

    it('surfaces an auth failure instead of pretending PENDING', async () => {
      fetchSpy
        .mockReturnValueOnce(reply({ access_token: 'tok' }))
        .mockReturnValueOnce(
          reply({ detail: 'Could not validate credentials' }, 401),
        );
      await expect(
        vivaCloudTerminalAdapter.fetchStatus(freshCtx(), 'gp_1'),
      ).rejects.toThrow(/Could not validate credentials/);
    });

    it('rejects an empty session reference', async () => {
      await expect(
        vivaCloudTerminalAdapter.fetchStatus(freshCtx(), ''),
      ).rejects.toThrow(/Session-Referenz/);
    });
  });
});

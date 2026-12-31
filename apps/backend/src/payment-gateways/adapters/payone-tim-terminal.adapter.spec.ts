import { GatewayError, type GatewayContext } from './adapter';
import { payoneTimTerminalAdapter } from './payone-tim-terminal.adapter';

// Request/response shapes here come from the published TIM Terminal API v2
// OpenAPI examples (SimplePaymentRequest/SimplePaymentResponse/
// AsyncAcknowledgement/AbortPaymentRequest, spec 5.1-WL2.1.5) — the same
// payloads a real terminal/PAYONE backend produces.

const ctx: GatewayContext = {
  mode: 'TEST',
  credentials: {
    apiKeyId: 'key-1',
    apiSecret: 'sec-1',
    merchantId: 'WL000UMID0000001',
    terminalId: 'UTID-1',
  },
};

const input = {
  amountMinor: 10411, // €104.11, the spec example amount
  currency: 'EUR',
  reference: 'gp-tim-1',
  description: 'Tisch 4',
  returnUrl: 'https://x/pay/return?gp=1',
  notifyUrl:
    'https://x/api/v1/payment-gateways/webhook/r1/payone-tim-terminal/TEST',
};

interface Call {
  url: string;
  method: string;
  body: string;
  headers: Record<string, string>;
}
const calls: Call[] = [];

function lastCall(): Call {
  if (calls.length === 0) throw new Error('no request captured');
  return calls[calls.length - 1];
}
function lastBody(): Record<string, unknown> {
  const raw = lastCall().body;
  if (!raw) throw new Error('no request body captured');
  return JSON.parse(raw) as Record<string, unknown>;
}

function nexoApproved(exchangeId: string, reference = 'R26197055') {
  return {
    data: {
      SaleToPOIServiceResponse: {
        Header: {
          MessageFunction: 'SaleFinancialServiceResponse',
          ProtocolVersion: '5.1-WL2.1.5',
          ExchangeIdentification: exchangeId,
        },
        ServiceResponse: {
          Environment: {
            Card: { CardBrand: 'VISA CREDIT', MaskedPAN: 'XXXXXXXXXXXX0119' },
          },
          Response: { Response: 'Successful' },
          TransactionResponse: {
            AuthorisationResult: {
              ResponseToAuthorisation: { Response: 'Approved' },
              AuthorisationCode: '678803',
            },
          },
          ServiceContent: 'FinancialPaymentResponse',
          PaymentResponse: {
            SaleTransactionIdentification: {
              TransactionDateTime: '2026-05-07T14:35:22.0+01:00',
              TransactionReference: reference,
            },
            RetailerPaymentResult: {
              TransactionType: 'CardPayment',
              RequestedTransaction: {
                TransactionType: 'CardPayment',
                MerchantReferenceData: 'gp-tim-1',
                TransactionIdentification: {
                  TransactionDateTime: '2026-05-07T14:35:22.0+01:00',
                  TransactionReference: reference,
                },
                TransactionDetails: { Currency: 'EUR', TotalAmount: 104.11 },
              },
            },
          },
        },
      },
    },
    requestId: '550e8400-e29b-41d4-a716-446655440000',
  };
}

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
        method: init?.method ?? 'GET',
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

/** Queue of responses consumed in call order (terminal lookup, then payment). */
function useFetchQueue(...responses: { status: number; body: unknown }[]) {
  jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation((url: RequestInfo | URL, init?: RequestInit) => {
      const next = responses.shift();
      if (!next) throw new Error('unexpected extra fetch call');
      calls.push({
        url:
          typeof url === 'string'
            ? url
            : url instanceof URL
              ? url.href
              : url.url,
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? init.body : '',
        headers: (init?.headers ?? {}) as Record<string, string>,
      });
      return Promise.resolve(
        new Response(JSON.stringify(next.body), {
          status: next.status,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });
}

describe('payone-tim-terminal adapter (Worldline TIM v2)', () => {
  afterEach(() => {
    calls.length = 0;
    jest.restoreAllMocks();
  });

  it('sends the spec-mandated Nexo header on a card payment', async () => {
    useFetch(200, { data: null, requestId: 'req' });
    await payoneTimTerminalAdapter.createPayment(ctx, input);
    const body = lastBody();
    const req = body.SaleToPOIServiceRequest as Record<string, unknown>;
    const header = req.Header as Record<string, unknown>;
    expect(header.MessageFunction).toBe('SaleFinancialServiceRequest');
    expect(header.ProtocolVersion).toBe('5.1-WL2.1.5');
    // ExchangeIdentification MUST be a UUID (spec rejects non-UUID with 400).
    expect(header.ExchangeIdentification).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    const ssi = header.SalesSystemInfo as Record<string, unknown>;
    expect(ssi.IntegratorId).toBeTruthy();
    expect((ssi.SaleSoftware as unknown[]).length).toBeGreaterThan(0);
    const service = req.ServiceRequest as Record<string, unknown>;
    expect(service.ServiceContent).toBe('FinancialPaymentRequest');
    const payment = service.PaymentRequest as Record<string, unknown>;
    const tx = payment.PaymentTransaction as Record<string, unknown>;
    expect(tx.TransactionType).toBe('CardPayment');
    const details = tx.TransactionDetails as Record<string, unknown>;
    // Terminal amounts are decimals: 10411 minor => 104.11
    expect(details.TotalAmount).toBe(104.11);
    expect(details.Currency).toBe('EUR');
    expect(tx.MerchantReferenceData).toBe('gp-tim-1');
    // URL and auth shape
    expect(lastCall().url).toContain(
      '/api/v2/merchants/WL000UMID0000001/terminals/UTID-1/payments/sync',
    );
    expect(lastCall().headers.Authorization).toMatch(/^GCS v1HMAC:key-1:/);
    expect(lastCall().headers['X-GCS-Idempotence-Key']).toBe(
      header.ExchangeIdentification,
    );
  });

  it('derives the exchange id deterministically from the reference', async () => {
    useFetch(200, { data: null });
    const a = await payoneTimTerminalAdapter.createPayment(ctx, input);
    calls.length = 0;
    const b = await payoneTimTerminalAdapter.createPayment(ctx, input);
    expect(a.providerRef).toBe(b.providerRef);
    // and again after a full reset to prove it is not call-order dependent
    jest.restoreAllMocks();
    useFetch(200, { data: null });
    const c = await payoneTimTerminalAdapter.createPayment(ctx, input);
    expect(c.providerRef).toBe(a.providerRef);
  });

  it('maps an approved Nexo payment response to PAID with minor units', async () => {
    const exchangeId = '11111111-2222-4333-8444-555555555555';
    useFetch(200, nexoApproved(exchangeId));
    const s = await payoneTimTerminalAdapter.fetchStatus(ctx, exchangeId);
    expect(s.state).toBe('PAID');
    expect(s.paymentMethod).toBe('CARD');
    expect(s.paidMinor).toBe(10411);
    expect(s.requestedMinor).toBe(10411);
    expect(s.currency).toBe('EUR');
    expect(s.reference).toBe('gp-tim-1');
    expect(s.providerPaymentId).toBe('R26197055');
    expect(lastCall().url).toContain(
      '/api/v2/merchants/WL000UMID0000001/transactions/11111111-2222-4333-8444-555555555555/status',
    );
  });

  it('never treats delivery statuses as payment outcomes', async () => {
    for (const status of [
      'ACCEPTED',
      'PROCESSING',
      'PROCESSED',
      'NO_RESPONSE_FROM_TERMINAL',
    ]) {
      useFetch(200, {
        transactionId: '11111111-2222-4333-8444-555555555555',
        status,
      });
      const s = await payoneTimTerminalAdapter.fetchStatus(
        ctx,
        '11111111-2222-4333-8444-555555555555',
      );
      expect(s.state).toBe('PENDING');
    }
  });

  it('maps a declined Nexo response to FAILED with the provider wording', async () => {
    const exchangeId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    useFetch(200, {
      data: {
        SaleToPOIServiceResponse: {
          Header: { ExchangeIdentification: exchangeId },
          ServiceResponse: {
            Response: { Response: 'Successful' },
            TransactionResponse: {
              AuthorisationResult: {
                ResponseToAuthorisation: { Response: 'Declined' },
              },
            },
            PaymentResponse: {
              SaleTransactionIdentification: {
                TransactionReference: 'R-1',
              },
              RetailerPaymentResult: {
                RequestedTransaction: {
                  TransactionDetails: { Currency: 'EUR', TotalAmount: 5 },
                },
              },
            },
          },
        },
      },
    });
    const s = await payoneTimTerminalAdapter.fetchStatus(ctx, exchangeId);
    expect(s.state).toBe('FAILED');
    expect(s.paidMinor).toBe(0);
    expect(s.providerMessage).toBe('Declined');
  });

  it('sends TransactionType=Refund against the original transaction', async () => {
    useFetch(200, {
      data: {
        SaleToPOIServiceResponse: {
          Header: { ExchangeIdentification: 'e' },
          ServiceResponse: { Response: { Response: 'Successful' } },
        },
      },
    });
    const r = await payoneTimTerminalAdapter.refund(ctx, {
      providerPaymentId:
        '2;00999100022;19940829991;79429;010099910002219940829991;',
      amountMinor: 500,
      currency: 'EUR',
      reference: 'gr-1',
    });
    expect(r.providerRefundId).toBeTruthy();
    expect(r.state).toBe('PENDING');
    const tx = lastBody().SaleToPOIServiceRequest as Record<string, unknown>;
    const service = tx.ServiceRequest as Record<string, unknown>;
    const payment = service.PaymentRequest as Record<string, unknown>;
    const pt = payment.PaymentTransaction as Record<string, unknown>;
    expect(pt.TransactionType).toBe('Refund');
    const orig = pt.OriginalTransaction as Record<string, unknown>;
    const origId = orig.TransactionIdentification as Record<string, unknown>;
    expect(origId.TransactionReference).toBe(
      '2;00999100022;19940829991;79429;010099910002219940829991;',
    );
  });

  it('throws GatewayError when the refund is rejected', async () => {
    useFetch(200, {
      data: {
        SaleToPOIServiceResponse: {
          Header: { ExchangeIdentification: 'e' },
          ServiceResponse: { Response: { Response: 'Failure' } },
        },
      },
    });
    await expect(
      payoneTimTerminalAdapter.refund(ctx, {
        providerPaymentId: 'orig-ref',
        amountMinor: 500,
        currency: 'EUR',
        reference: 'gr-2',
      }),
    ).rejects.toBeInstanceOf(GatewayError);
  });

  it('aborts with SaleToPOIAbort naming the original transaction', async () => {
    useFetch(200, { requestId: 'r' });
    await expect(
      payoneTimTerminalAdapter.abortPayment(
        ctx,
        '11111111-2222-4333-8444-555555555555',
      ),
    ).resolves.toBe(true);
    const body = lastBody().SaleToPOIAbort as Record<string, unknown>;
    const header = body.Header as Record<string, unknown>;
    expect(header.MessageFunction).toBe('Abort');
    expect(lastCall().url).toContain('/payments/abort');
    const abort = body.Abort as Record<string, unknown>;
    const sys = abort.SystemAbort as Record<string, unknown>;
    expect(sys.ExchangeIdentification).toBe(
      '11111111-2222-4333-8444-555555555555',
    );
  });

  it('rejects webhooks: the nexoResponse signature is undocumented', () => {
    expect(() => payoneTimTerminalAdapter.verifyWebhook(ctx, {}, '{}')).toThrow(
      GatewayError,
    );
  });

  it('testConnection lists connected terminals or asks to connect one', async () => {
    useFetch(200, {
      data: {
        umid: 'WL000UMID0000001',
        connectedTerminals: [{ utid: 'UTID-1' }, { utid: 'UTID-2' }],
      },
    });
    const ok = await payoneTimTerminalAdapter.testConnection(ctx);
    expect(ok.ok).toBe(true);
    expect(ok.message).toContain('UTID-1');
  });

  it('resolves the first connected terminal when no UTID is pinned', async () => {
    // fresh context WITHOUT a pinned terminalId to exercise auto-resolution
    const auto: GatewayContext = {
      mode: 'TEST',
      credentials: {
        apiKeyId: 'key-1',
        apiSecret: 'sec-1',
        merchantId: 'WL000UMID0000001',
      },
    };
    useFetchQueue(
      {
        status: 200,
        body: {
          data: {
            umid: 'WL000UMID0000001',
            connectedTerminals: [{ utid: 'UTID-AUTO' }],
          },
        },
      },
      { status: 200, body: { data: null } },
    );
    await payoneTimTerminalAdapter.createPayment(auto, input);
    expect(lastCall().url).toContain('/terminals/UTID-AUTO/payments/sync');
  });

  it('fails loudly without any credentials', async () => {
    await expect(
      payoneTimTerminalAdapter.createPayment(
        { mode: 'TEST', credentials: { merchantId: 'm' } },
        input,
      ),
    ).rejects.toBeInstanceOf(GatewayError);
  });
});

import { createHash, randomUUID } from 'crypto';
import {
  GatewayError,
  type CreatePaymentInput,
  type CreatePaymentResult,
  type GatewayContext,
  type PaymentGatewayAdapter,
  type RemoteStatus,
  type TestOutcome,
  type VerifiedWebhook,
} from './adapter';
import { gatewayFetch } from './http';

// Nexi XPay (Greece) Hosted Payment Page, pinned to IRIS.
//
// IRIS is DIAS' instant account-to-account scheme and is enabled by default
// for every Greek XPay merchant, so no per-merchant activation is needed —
// unlike card circuits. The HPP request sets paymentService=IRIS, which per
// Nexi's docs restricts the page to that method, so whatever settles is an
// IRIS transfer (myDATA payment type 8) by construction.
//
// Docs:
//   https://developer.nexigroup.com/xpaygreece/en-EU/docs/iris-payments/
//   https://developer.nexigroup.com/xpaygreece/en-EU/api/  (POST /orders/hpp,
//   GET /orders/{orderId})
//   https://developer.nexigroup.com/xpaygreece/en-EU/docs/test-environment/
const TEST_BASE =
  'https://xpaysandbox.nexigroup.com/api/phoenix-0.0/psp/api/v1';
const LIVE_BASE = 'https://xpay.nexigroup.com/api/phoenix-0.0/psp/api/v1';
const base = (c: GatewayContext) => (c.mode === 'TEST' ? TEST_BASE : LIVE_BASE);

/** Nexi requires a UUID v4 Correlation-Id on every call for traceability. */
function headers(c: GatewayContext): Record<string, string> {
  return {
    'X-Api-Key': c.credentials.apiKey,
    'Correlation-Id': randomUUID(),
    'Content-Type': 'application/json',
  };
}

interface NexiOperation {
  operationId?: string;
  operationType?: string;
  operationResult?: string;
  operationAmount?: string;
  operationCurrency?: string;
  /** The circuit that actually carried the money, e.g. "IRIS". */
  paymentCircuit?: string;
  additionalData?: { transaction_id?: string };
}

interface NexiOrder {
  orderId?: string;
  operations?: NexiOperation[];
}

/**
 * Nexi's operationResult vocabulary for HPP (from the POST /orders/hpp doc):
 * AUTHORIZED, EXECUTED, DECLINED, CANCELED, THREEDS_FAILED, DENIED_BY_RISK,
 * FAILED, PENDING. IRIS only supports implicit capture, so EXECUTED is the
 * terminal "money moved" state — AUTHORIZED would be a card authorisation.
 */
function mapState(result: string | undefined): RemoteStatus['state'] {
  switch (result) {
    case 'EXECUTED':
      return 'PAID';
    case 'AUTHORIZED':
    case 'PENDING':
      return 'PENDING';
    case 'CANCELED':
      return 'EXPIRED';
    case 'DECLINED':
    case 'THREEDS_FAILED':
    case 'DENIED_BY_RISK':
    case 'FAILED':
      return 'FAILED';
    default:
      return 'PENDING';
  }
}

/** The operation that decides the order's outcome (newest one wins). */
function decisiveOperation(order: NexiOrder): NexiOperation | undefined {
  const ops = order.operations ?? [];
  const settled = [...ops].reverse().find((o) => o.operationResult);
  return settled ?? ops.at(-1);
}

export const nexiAdapter: PaymentGatewayAdapter = {
  key: 'nexi',
  name: 'Nexi XPay (IRIS)',
  docsUrl:
    'https://developer.nexigroup.com/xpaygreece/en-EU/docs/iris-payments/',
  integration: 'Nexi XPay Hosted Payment Page, restricted to IRIS (A2A)',
  hostedCheckout: true,
  limitations: [
    'IRIS only: the HPP is created with paymentService=IRIS, so card payments are not possible through this connection. Use another provider for cards.',
    'IRIS is implicit capture only (no pre-authorisation, no delayed capture) — Nexi settles in the same step as the payer approval.',
    'Nexi does not sign outcome notifications, so a webhook is treated as a trigger only: the booking decision always comes from the server-side GET /orders/{orderId} with the merchant API key.',
    'If no webhook arrives (firewall, retry exhaustion), the POS polling of the payment status still settles the bill.',
    'Amounts are sent in the smallest currency unit as a decimal string, per the XPay API reference (50 EUR = "5000"). The IRIS doc example writes "10" for 10 EUR; the first live/sandbox test must confirm the unit before production.',
    'Refunds are not wired: XPay exposes POST /operations/{operationId}/refunds, but an unverified request shape on a payment interface is worse than a manual refund in the Nexi back office.',
    'IRIS carries no AADE provider signature/transaction id (unlike Viva terminals), so myDATA type 8 travels without ftPayItemCaseData signature fields.',
  ],
  fields: [
    {
      key: 'apiKey',
      label: 'XPay API key (X-Api-Key)',
      secret: true,
      required: true,
      help: 'Test: the IRIS test key published by Nexi (8470844e-…). Live: Nexi back office → terminals → API key of the terminal that has IRIS enabled.',
    },
    {
      key: 'language',
      label: 'Checkout page language (ELL, ENG, …)',
      secret: false,
      required: false,
      help: 'ISO 639-2 three-letter code of the Nexi payment page. Defaults to ELL (Greek).',
    },
  ],

  async testConnection(c: GatewayContext): Promise<TestOutcome> {
    // No dedicated ping endpoint: listing the merchant's payment methods is
    // the cheapest authenticated call and proves the API key works.
    try {
      await gatewayFetch<unknown>(`${base(c)}/payment_methods`, {
        headers: headers(c),
      });
      return { ok: true, message: 'Nexi accepted the API key.' };
    } catch (e) {
      return { ok: false, message: (e as Error).message };
    }
  },

  async createPayment(
    c: GatewayContext,
    i: CreatePaymentInput,
  ): Promise<CreatePaymentResult> {
    if (i.currency.toUpperCase() !== 'EUR') {
      throw new GatewayError('Nexi IRIS needs EUR amounts', 400);
    }
    if (i.paymentMethod !== 'IRIS') {
      throw new GatewayError(
        'The Nexi adapter serves the IRIS rail only — use another provider for card payments',
        400,
      );
    }
    const amount = String(i.amountMinor);
    const language = (c.credentials.language ?? 'ELL').trim().toUpperCase();
    const r = await gatewayFetch<{
      hostedPage?: string;
      securityToken?: string;
    }>(`${base(c)}/orders/hpp`, {
      method: 'POST',
      headers: headers(c),
      body: JSON.stringify({
        order: {
          // Our GatewayPayment id: unique per intent and <= 27 chars, which
          // is Nexi's limit for the merchant order id.
          orderId: i.reference,
          amount,
          currency: 'EUR',
          description: i.description.slice(0, 255),
        },
        paymentSession: {
          actionType: 'PAY',
          amount,
          language: /^[A-Z]{3}$/.test(language) ? language : 'ELL',
          // IRIS settles in one step; asking for anything else would be
          // rejected by the circuit.
          captureType: 'IMPLICIT',
          // paymentService restricts the page to IRIS, which is what makes
          // the settled instrument provable without extra data.
          paymentService: 'IRIS',
          resultUrl: i.returnUrl,
          cancelUrl: i.returnUrl,
          notificationUrl: i.notifyUrl,
        },
      }),
    });
    if (!r.hostedPage) {
      throw new GatewayError('Nexi returned no hosted payment page URL');
    }
    // providerRef is our own order id: it is what GET /orders/{orderId}
    // takes, and the notification echoes it back.
    return { providerRef: i.reference, checkoutUrl: r.hostedPage };
  },

  async fetchStatus(c, providerRef): Promise<RemoteStatus> {
    const order = await gatewayFetch<NexiOrder>(
      `${base(c)}/orders/${encodeURIComponent(providerRef)}`,
      { headers: headers(c) },
    );
    const op = decisiveOperation(order);
    if (!op) {
      // Nothing recorded yet: the payer has not reached the bank.
      return {
        state: 'PENDING',
        paidMinor: 0,
        requestedMinor: 0,
        currency: 'EUR',
        reference: providerRef,
        providerPaymentId: null,
      };
    }
    const state = mapState(op.operationResult);
    const amount = Number(op.operationAmount ?? 0);
    // paymentCircuit names the rail that actually carried the money: "IRIS"
    // for an instant transfer. Anything else (a card circuit) is reported so
    // the service's instrument check can refuse to book it as type 8.
    const circuit = op.paymentCircuit?.toUpperCase();
    const paymentMethod: RemoteStatus['paymentMethod'] | undefined =
      circuit === 'IRIS' ? 'IRIS' : circuit ? 'CARD' : undefined;
    return {
      state,
      paymentMethod,
      paidMinor: state === 'PAID' ? amount : 0,
      requestedMinor: amount,
      currency: (op.operationCurrency ?? 'EUR').toUpperCase(),
      reference: providerRef,
      providerPaymentId: op.operationId ?? null,
      providerEventCode: op.operationResult,
      providerMessage:
        state === 'PAID' || state === 'PENDING'
          ? null
          : `Nexi operation result: ${op.operationResult ?? 'unknown'}`,
    };
  },

  verifyWebhook(_c, headers, rawBody): VerifiedWebhook {
    // Nexi signs nothing: the notification body carries only the order id and
    // an optional per-order securityToken that we do not store. Accepting the
    // body as a *trigger* is safe because the service never books from it —
    // it looks the order up with our API key (fetchStatus) and books only
    // what Nexi reports there. A spoofed notification can therefore at worst
    // cause one extra status poll.
    const contentType = headers['content-type'] ?? '';
    if (contentType && !contentType.includes('json')) {
      throw new GatewayError('Unexpected notification content type');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      throw new GatewayError('Malformed notification body');
    }
    if (typeof parsed !== 'object' || parsed === null) {
      throw new GatewayError('Malformed notification body');
    }
    const rec = parsed as Record<string, unknown>;
    const orderId = typeof rec.orderId === 'string' ? rec.orderId : null;
    if (!orderId) throw new GatewayError('Notification names no order');
    return {
      eventId: createHash('sha256').update(rawBody).digest('hex'),
      providerRef: orderId,
    };
  },
};

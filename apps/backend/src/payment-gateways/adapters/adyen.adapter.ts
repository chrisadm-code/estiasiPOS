import { createHash, createHmac } from 'crypto';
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
import { safeEqual } from './signature';

// Adyen Checkout payment links, restricted to IRIS. IRIS is the Greek DIAS
// instant A2A rail (myDATA payment type 8) that Adyen serves online: the
// guest opens the link, selects their bank (or scans in the issuer app) and
// approves in their banking app. Docs:
//   https://docs.adyen.com/payment-methods/iris/api-only
//   https://docs.adyen.com/online-payments/build/payment-links
//   Webhook HMAC: 8 colon-joined fields per Adyen's webhooks-verify doc —
//   pspReference, originalReference, merchantAccountCode, merchantReference,
//   amount.value, amount.currency, eventCode, success — HMAC-SHA256 with the
//   hex-decoded key, output base64 in the Adyen-Signature header.
const TEST_API = 'https://checkout-test.adyen.com';
const LIVE_API = 'https://checkout.adyen.com';
const VERSION = 'v70';
const api = (c: GatewayContext) => (c.mode === 'TEST' ? TEST_API : LIVE_API);

const headers = (c: GatewayContext, idempotencyKey?: string) => ({
  'X-API-Key': c.credentials.apiKey,
  'Content-Type': 'application/json',
  ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
});

interface AdyenLink {
  id: string;
  status: 'active' | 'pending' | 'authorised' | 'cancelled' | 'expired';
  url?: string;
  reference?: string | null;
  amount?: { value: number; currency: string };
}

/**
 * Only Adyen's webhook HMAC key is hex-encoded (per the official verifier);
 * its output travels base64 in the Adyen-Signature header.
 */
function webhookHmac(hexKey: string, dataToSign: string): string {
  return createHmac('sha256', Buffer.from(hexKey, 'hex'))
    .update(dataToSign, 'utf8')
    .digest('base64');
}

export const adyenAdapter: PaymentGatewayAdapter = {
  key: 'adyen',
  name: 'Adyen (IRIS Payment Link)',
  docsUrl: 'https://docs.adyen.com/payment-methods/iris/api-only',
  integration: 'Adyen Checkout payment link (IRIS only, A2A)',
  hostedCheckout: true,
  limitations: [
    'IRIS only: links are pinned to allowedPaymentMethods=["iris"] — create one with the CARD rail and the adapter rejects it. No card payments.',
    'The guest settles in their banking app; the outcome is fetched by link status polling and (faster) by the AUTHORISATION webhook. Polling is what must not be dropped.',
    'No refunds wired yet: an IRIS instant payment is refunded in the Adyen Customer Area (Refund against the payment link payment) until an API refund path is added.',
    'Live onboarding: IRIS must be requested from the Greek bank and Adyen (DIAS code + merchant account + stores) and IRIS enabled in the Customer Area before live traffic.',
    'Webhook matching keys on the notification originalReference (the payment link id); a notification without it still settles through status polling.',
  ],
  fields: [
    {
      key: 'apiKey',
      label: 'Checkout API key',
      secret: true,
      required: true,
      help: 'Customer Area → Developers → API keys (client key is NOT enough; server calls need an API key).',
    },
    {
      key: 'merchantAccount',
      label: 'Merchant account name',
      secret: false,
      required: true,
    },
    {
      key: 'webhookSecret',
      label: 'Webhook HMAC key',
      secret: true,
      required: false,
      help: 'Customer Area → Developers → Webhooks → HMAC key (hex). Without it only status polling settles payments.',
    },
  ],

  async testConnection(c: GatewayContext): Promise<TestOutcome> {
    // /paymentMethods is the cheapest authenticated round trip every
    // Checkout credential may call; it proves key and account work.
    try {
      await gatewayFetch<{ paymentMethods?: unknown[] }>(
        `${api(c)}/${VERSION}/paymentMethods`,
        {
          method: 'POST',
          headers: headers(c),
          body: JSON.stringify({
            merchantAccount: c.credentials.merchantAccount,
          }),
        },
      );
      return { ok: true, message: 'Adyen accepted the API key.' };
    } catch (e) {
      return { ok: false, message: (e as Error).message };
    }
  },

  async createPayment(
    c: GatewayContext,
    i: CreatePaymentInput,
  ): Promise<CreatePaymentResult> {
    if (i.currency.toUpperCase() !== 'EUR') {
      throw new GatewayError('Adyen IRIS needs EUR amounts', 400);
    }
    if (i.paymentMethod !== 'IRIS') {
      throw new GatewayError(
        'The Adyen adapter serves the IRIS rail only — use another provider for card payments',
        400,
      );
    }
    const link = await gatewayFetch<AdyenLink>(
      `${api(c)}/${VERSION}/paymentLinks`,
      {
        method: 'POST',
        headers: headers(c, i.reference),
        // allowedPaymentMethods pins the link to IRIS, so whatever settles
        // there is an IRIS instant payment by construction (myDATA type 8).
        body: JSON.stringify({
          merchantAccount: c.credentials.merchantAccount,
          amount: { value: i.amountMinor, currency: i.currency.toUpperCase() },
          allowedPaymentMethods: ['iris'],
          reference: i.reference,
          description: i.description.slice(0, 280),
          metadata: { gatewayPaymentId: i.reference },
        }),
      },
    );
    if (!link.id || !link.url) {
      throw new GatewayError('Adyen returned no payment link URL');
    }
    return { providerRef: link.id, checkoutUrl: link.url };
  },

  async fetchStatus(c, providerRef): Promise<RemoteStatus> {
    const link = await gatewayFetch<AdyenLink>(
      `${api(c)}/${VERSION}/paymentLinks/${encodeURIComponent(providerRef)}`,
      { headers: headers(c) },
    );
    // The link can only settle as IRIS (pinned at create), so the instrument
    // is known without per-transaction data. Status decides the state.
    const base = {
      paymentMethod: 'IRIS' as const,
      requestedMinor: link.amount?.value ?? 0,
      paidMinor: link.status === 'authorised' ? (link.amount?.value ?? 0) : 0,
      currency: (link.amount?.currency ?? '').toUpperCase(),
      reference: link.reference ?? null,
      providerPaymentId: providerRef,
    };
    switch (link.status) {
      case 'authorised':
        return { ...base, state: 'PAID' };
      case 'pending':
      case 'active':
        return { ...base, state: 'PENDING' };
      case 'expired':
        return {
          ...base,
          state: 'EXPIRED',
          providerMessage: 'Payment link expired',
        };
      case 'cancelled':
        return { ...base, state: 'FAILED', providerMessage: 'Link cancelled' };
    }
  },

  verifyWebhook(c, headers_, rawBody): VerifiedWebhook {
    const hexKey = c.credentials.webhookSecret;
    const signature = headers_['adyen-signature'];
    if (!hexKey || !signature) {
      throw new GatewayError('Missing webhook signature');
    }
    const notification = JSON.parse(rawBody) as {
      notificationItems?: {
        NotificationRequestItem?: Record<string, unknown> & {
          pspReference?: string;
          originalReference?: string;
          merchantAccountCode?: string;
          merchantReference?: string;
          amount?: { value?: number; currency?: string };
          eventCode?: string;
          success?: string;
        };
      }[];
    };
    const item = notification.notificationItems?.[0]?.NotificationRequestItem;
    if (!item) throw new GatewayError('Malformed webhook payload');

    // Adyen's official verifier signs ONLY these 8 fields, colon-joined and
    // escaped — not the raw body. Missing originals join as empty strings.
    // Values are scalars by contract (ids, amount parts, flags). Narrowing the
    // parameter keeps the stringification explicit instead of relying on
    // String() of an unknown object.
    const esc = (v: string | number | undefined) =>
      String(v ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/:/g, '\\:');
    const dataToSign = [
      esc(item.pspReference),
      esc(item.originalReference),
      esc(item.merchantAccountCode),
      esc(item.merchantReference),
      esc(item.amount?.value ?? ''),
      esc(item.amount?.currency ?? ''),
      esc(item.eventCode),
      esc(item.success),
    ].join(':');
    if (!safeEqual(signature, webhookHmac(hexKey, dataToSign))) {
      throw new GatewayError('Webhook signature mismatch');
    }
    return {
      eventId: createHash('sha256').update(rawBody).digest('hex'),
      // originalReference carries the payment link id on payment-link
      // notifications; pspReference alone is the transaction id.
      providerRef: (item.originalReference as string) || null,
    };
  },
};

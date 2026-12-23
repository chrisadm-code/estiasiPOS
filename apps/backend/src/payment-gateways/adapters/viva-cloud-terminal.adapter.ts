import {
  GatewayError,
  type CreatePaymentResult,
  type GatewayContext,
  type PaymentGatewayAdapter,
  type RemoteStatus,
  type TestOutcome,
  type VerifiedWebhook,
} from './adapter';
import { gatewayFetch } from './http';
import { iso4217AlphaToNumeric, iso4217NumericToAlpha } from './viva.adapter';

// Viva.com Cloud Terminal API (EFT POS / ECR) — the server-driven counterpart
// to the App-to-App deep link in viva.adapter.ts.
//
// Why a separate adapter and not a branch inside vivaAdapter:
//  - DIFFERENT credentials. Viva issues two credential pairs in
//    Settings → API Access: "POS APIs Credentials" (POS activation +
//    Cloud Terminal API) and "Client (Smart Checkout) Credentials" (OAuth2
//    payment APIs). Verified 2026-12-23: the Smart Checkout pair gets a 401
//    "Could not validate credentials" on /ecr/v1/*, byte-identical to a
//    garbage token, while it works on /checkout/v2 — i.e. the wrong pair is
//    rejected wholesale, not merely under-scoped.
//  - DIFFERENT flow: no custom URL scheme and no terminal app on the caller's
//    device. The server dispatches the sale, the terminal picks it up, and we
//    poll the session. That is what makes it usable from a desktop browser,
//    where App-to-App cannot work at all (a browser has no app identity).
//
// Shapes below are taken from the published OpenAPI document
// (https://api.vivapayments.com/ecr/v1/openapi.json, openapi 3.1.0, title
// "cloud-ecr"), schemas DeviceSearch/DeviceOut/TransactionSaleIn/SessionOut.
// Every /ecr/v1/ payload is camelCase.
//
// Docs:
//   https://developer.viva.com/apis-for-point-of-sale/card-terminals-devices/rest-api/
//   https://developer.viva.com/getting-started/find-your-account-credentials/pos-apis-credentials/

const accountsBase = (c: GatewayContext) =>
  c.mode === 'TEST'
    ? 'https://demo-accounts.vivapayments.com'
    : 'https://accounts.vivapayments.com';

const apiBase = (c: GatewayContext) =>
  c.mode === 'TEST'
    ? 'https://demo-api.vivapayments.com'
    : 'https://api.vivapayments.com';

const basicAuth = (ctx: GatewayContext) =>
  Buffer.from(
    `${ctx.credentials.clientId}:${ctx.credentials.clientSecret}`,
  ).toString('base64');

/** Bearer tokens per mode+credential pair. Separate cache from the App-to-App
 * adapter on purpose: the POS pair and the Smart Checkout pair are distinct
 * secrets and must never share a cached token. */
const tokenCache = new Map<string, { token: string; expiresAt: number }>();

async function posToken(ctx: GatewayContext): Promise<string> {
  const cacheKey = `${ctx.mode}:${ctx.credentials.clientId}:${ctx.credentials.clientSecret.length}`;
  const hit = tokenCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now() + 30_000) return hit.token;
  const t = await gatewayFetch<{ access_token?: string; expires_in?: number }>(
    `${accountsBase(ctx)}/connect/token`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth(ctx)}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    },
  );
  if (!t?.access_token) {
    throw new GatewayError(
      'Viva POS: der Token-Endpunkt hat kein access_token zurückgegeben.',
    );
  }
  tokenCache.set(cacheKey, {
    token: t.access_token,
    expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000,
  });
  return t.access_token;
}

interface DeviceOut {
  terminalId: string;
  virtualTerminalId?: string | null;
  sourceCode?: string | null;
  statusId?: number | null;
}

interface SessionOut {
  sessionId: string;
  terminalId: string;
  cashRegisterId: string;
  amount: number;
  currencyCode: string;
  merchantReference?: string | null;
  success: boolean;
  eventId: number;
  transactionId?: string | null;
  transactionTypeId?: number | null;
  bankId?: string | null;
  cardType?: string | null;
  applicationLabel?: string | null;
  aadeTransactionId?: string | null;
  message?: string | null;
}

/**
 * Event IDs from the API reference. 1100 means "still processing, keep
 * polling"; every other value is a terminal state.
 */
const EVENT_SUCCESS = 0;
const EVENT_IN_PROGRESS = 1100;
const EVENT_TERMINAL_TIMEOUT = 1003;
const EVENT_ABORTED = 1016;

/**
 * The terminal whose sale we dispatch. A connection may pin one explicitly
 * (a shop with several terminals needs this); otherwise the first "live"
 * device of the merchant is used. Resolving it once per call keeps the
 * configuration minimal without hiding which device was chosen.
 */
async function resolveTerminalId(ctx: GatewayContext): Promise<string> {
  const pinned = ctx.credentials.terminalId?.trim();
  if (pinned) return pinned;

  const devices = await gatewayFetch<DeviceOut[]>(
    `${apiBase(ctx)}/ecr/v1/devices:search`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await posToken(ctx)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ statusId: 1 }),
    },
  );
  const list = Array.isArray(devices) ? devices : [];
  if (list.length === 0) {
    throw new GatewayError(
      'Viva POS: für diesen Merchant ist kein aktives Terminal registriert. ' +
        'Die Viva.com Terminal App auf einem Gerät anmelden (Settings → ' +
        'Terminals) oder die Terminal ID in der Connection eintragen.',
    );
  }
  return list[0].terminalId;
}

export const vivaCloudTerminalAdapter: PaymentGatewayAdapter = {
  key: 'viva-cloud-terminal',
  name: 'Viva.com Cloud Terminal (Griechenland)',
  docsUrl:
    'https://developer.viva.com/apis-for-point-of-sale/card-terminals-devices/rest-api/',
  integration:
    'Viva Cloud Terminal REST (EFT POS): serverseitiger Sale an ein registriertes Terminal, Ergebnis über Session-Polling. Braucht KEINEN Browser-Handoff und funktioniert damit auch von einer Desktop-Kasse.',
  hostedCheckout: false,
  limitations: [
    'Ergebnis kommt über Session-Polling (GET /ecr/v1/sessions/{id}), nicht über Webhooks: die Signaturprüfung eines Cloud-Terminal-Webhooks ist nicht dokumentiert, verifyWebhook wirft deshalb bewusst.',
    'Die AADE-Felder der Session (aadeTransactionId, aadeResultCommand) werden noch NICHT in die myDATA-Kette weitergegeben — der RemoteStatus-Vertrag hat dafür kein Feld. Der Session-Response liefert sie, sie werden derzeit verworfen.',
    'Refunds sind nicht implementiert: POST /ecr/v1/transactions:refund braucht die parentSessionId, die RefundInput nicht führt.',
    'Braucht ein aktives, in der Viva.com Terminal App angemeldetes Gerät beim Merchant. Ohne Terminal schlägt der Sale fehl.',
    'Braucht die „POS APIs Credentials" aus Settings → API Access. Die „Smart Checkout Credentials" werden von /ecr/v1/* mit HTTP 401 abgelehnt.',
  ],
  fields: [
    {
      key: 'clientId',
      label: 'Client ID (POS APIs Credentials)',
      secret: false,
      required: true,
      help: 'Demo-Portal (demo.vivapayments.com) → Settings → API Access → Abschnitt „POS APIs Credentials". NICHT die „Smart Checkout Credentials": die lehnt die POS-API mit HTTP 401 ab.',
      validate: (v) =>
        v.trim() === '' ? 'Client ID darf nicht leer sein' : null,
    },
    {
      key: 'clientSecret',
      label: 'Client Secret (POS APIs Credentials)',
      secret: true,
      required: true,
      help: 'Wird nur einmal angezeigt. Server-seitig für den OAuth2-Token-Abruf; gehört zum selben Paar wie die Client ID oben.',
    },
    {
      key: 'merchantId',
      label: 'Merchant ID',
      secret: false,
      required: false,
      help: 'Optional. Nur nötig, wenn du ISV-Multimerchant nutzt; für einen einzelnen Merchant leer lassen.',
    },
    {
      key: 'terminalId',
      label: 'Terminal ID',
      secret: false,
      required: false,
      help: 'Optional. Leer = das erste aktive Gerät des Merchants wird automatisch verwendet. Bei mehreren Terminals die gewünschte ID eintragen (der Verbindungstest zeigt alle an).',
    },
    {
      key: 'cashRegisterId',
      label: 'Cash Register ID (Kassen-ID am Terminal)',
      secret: false,
      required: false,
      help: 'Optional. Kennung dieser Kasse, die das Terminal in seinen Belegen führt. Leer = "POS1".',
    },
  ],

  /**
   * Proves the credentials are POS credentials AND shows which terminals exist.
   * This is the check that separates "wrong credential pair" from "no device
   * registered" — the two failures that look identical from the POS.
   */
  async testConnection(ctx): Promise<TestOutcome> {
    try {
      const token = await posToken(ctx);
      const devices = await gatewayFetch<DeviceOut[]>(
        `${apiBase(ctx)}/ecr/v1/devices:search`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ statusId: 1 }),
        },
      );
      const list = Array.isArray(devices) ? devices : [];
      if (list.length === 0) {
        return {
          ok: true,
          message:
            'POS-Credentials akzeptiert, aber kein aktives Terminal registriert. ' +
            'Gerät in der Viva.com Terminal App anmelden, sonst kann kein Sale zugestellt werden.',
        };
      }
      const ids = list
        .map((d) => d.terminalId)
        .slice(0, 5)
        .join(', ');
      return {
        ok: true,
        message: `POS-Credentials akzeptiert. ${list.length} aktive(s) Terminal(s): ${ids}`,
      };
    } catch (e) {
      return { ok: false, message: (e as Error).message };
    }
  },

  async createPayment(ctx, input): Promise<CreatePaymentResult> {
    if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
      throw new GatewayError(
        'Viva POS: Betrag muss ein positiver Integer in Minor Units sein.',
      );
    }
    const currencyCode = iso4217AlphaToNumeric(input.currency);
    if (!currencyCode) {
      throw new GatewayError(
        `Viva POS: Währung ${input.currency} ist nicht als ISO-4217-Nummer hinterlegt.`,
      );
    }
    const terminalId = await resolveTerminalId(ctx);

    // The session id is OURS: we generate it, the terminal echoes it, and we
    // poll it. It becomes the payment's providerRef, which is exactly what
    // fetchStatus receives later.
    const sessionId = input.reference;

    await gatewayFetch<unknown>(`${apiBase(ctx)}/ecr/v1/transactions:sale`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await posToken(ctx)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sessionId,
        terminalId,
        cashRegisterId: ctx.credentials.cashRegisterId?.trim() || 'POS1',
        amount: input.amountMinor,
        currencyCode,
        merchantReference: input.reference,
        customerTrns: input.description.slice(0, 200),
        // Required by the schema even when zero.
        tipAmount: 0,
        // Let the terminal show the outcome and offer a receipt; the guest
        // is standing at the device, unlike the App-to-App handoff.
        showTransactionResult: true,
        showReceipt: true,
        // Preselect IRIS for an IRIS intent. Viva documents this parameter
        // as optional and strongly recommends leaving the customer free to
        // pick — so CARD simply omits it and the guest chooses.
        //
        // LOWERCASE on purpose. The published OpenAPI document
        // (api.vivapayments.com/ecr/v1/openapi.json, schema TransactionSaleIn)
        // has exactly one occurrence of this literal and it is `"iris"`:
        //   paymentMethod: {description: "We can use it to support IRIS QR
        //                   code.", examples: ["iris"]}
        // There is no enum, so a wrong casing is not rejected at dispatch —
        // it reaches the terminal, which then answers eventId 1073
        // "Transaction not supported by user" and renders 0 EUR.
        ...(input.paymentMethod === 'IRIS' ? { paymentMethod: 'iris' } : {}),
      }),
    });
    // HTTP 200 with an EMPTY body is the documented success shape here: it
    // means "dispatched to the terminal", not "paid". The outcome comes from
    // fetchStatus. No checkoutUrl and no deep link: there is nothing for the
    // guest to open, the terminal already has it.
    return { providerRef: sessionId, checkoutUrl: null };
  },

  /**
   * Polls the session. Called repeatedly by the POS while the guest pays, and
   * by /refresh — the same server-to-server proof the other adapters use. A
   * 404 means the terminal has not picked the session up yet, which is a
   * PENDING state, not an error.
   */
  async fetchStatus(ctx, providerRef): Promise<RemoteStatus> {
    if (!providerRef) {
      throw new GatewayError(
        'Viva POS: keine Session-Referenz zum Nachschlagen.',
      );
    }
    let body: SessionOut | { detail?: string | null } | null = null;
    try {
      body = await gatewayFetch<SessionOut | { detail?: string | null }>(
        `${apiBase(ctx)}/ecr/v1/sessions/${encodeURIComponent(providerRef)}`,
        {
          headers: { Authorization: `Bearer ${await posToken(ctx)}` },
        },
      );
    } catch (e) {
      if (e instanceof GatewayError && e.status === 404) {
        return {
          state: 'PENDING',
          paidMinor: 0,
          requestedMinor: 0,
          currency: 'EUR',
        };
      }
      throw e;
    }
    // Viva answers HTTP 202 {"detail":"The session is being processed"} while
    // the sale is still in flight. 202 is a 2xx, so gatewayFetch does not
    // throw and the body carries NO eventId. Reading that as a session used to
    // fall through to the FAILED branch as "eventId=undefined" — a pending
    // sale booked as a rejection. No numeric eventId means not decided yet.
    if (!body || typeof (body as SessionOut).eventId !== 'number') {
      return {
        state: 'PENDING',
        paidMinor: 0,
        requestedMinor: 0,
        currency: 'EUR',
        providerMessage:
          (body as { detail?: string | null } | null)?.detail ?? null,
      };
    }
    const s = body as SessionOut;

    const currency = iso4217NumericToAlpha(String(s.currencyCode ?? ''));
    const instrument: 'CARD' | 'IRIS' | undefined =
      s.bankId === 'NET_IRIS' ? 'IRIS' : s.bankId ? 'CARD' : undefined;

    if (s.eventId === EVENT_IN_PROGRESS) {
      return {
        state: 'PENDING',
        paymentMethod: instrument,
        paidMinor: s.amount ?? 0,
        requestedMinor: s.amount ?? 0,
        currency,
        reference: s.merchantReference ?? null,
        // eventId 1100 also arrives as "There is already a request in
        // progress" when ANOTHER session still occupies the terminal. Passing
        // the provider wording through lets the POS say that instead of
        // showing a silent spinner.
        providerMessage: s.message ?? null,
        providerEventCode: String(s.eventId),
      };
    }
    if (s.eventId === EVENT_SUCCESS && s.success === true) {
      return {
        state: 'PAID',
        paymentMethod: instrument,
        paidMinor: s.amount ?? 0,
        requestedMinor: s.amount ?? 0,
        currency,
        reference: s.merchantReference ?? null,
        providerPaymentId: s.transactionId ?? null,
      };
    }
    if (s.eventId === EVENT_TERMINAL_TIMEOUT || s.eventId === EVENT_ABORTED) {
      return {
        state: 'EXPIRED',
        paymentMethod: instrument,
        paidMinor: 0,
        requestedMinor: s.amount ?? 0,
        currency,
        reference: s.merchantReference ?? null,
        providerEventCode: String(s.eventId),
        providerMessage: s.message ?? null,
      };
    }
    // Declined, insufficient funds, bad parameters, generic error: the sale
    // did not happen. s.message carries the provider's wording and s.eventId
    // the raw code (e.g. 1073) — both recorded verbatim on the payment so the
    // cashier sees WHY instead of a bare FAILED, and so an undocumented code
    // like 1073 becomes evidence instead of a guess.
    return {
      state: 'FAILED',
      paymentMethod: instrument,
      paidMinor: 0,
      requestedMinor: s.amount ?? 0,
      currency,
      reference: s.merchantReference ?? null,
      providerPaymentId: s.transactionId ?? null,
      providerEventCode: String(s.eventId),
      providerMessage: s.message ?? null,
    };
  },

  /**
   * Cloud Terminal webhooks exist, but Viva does not publish their signature
   * scheme. Inventing one would be worse than not accepting them: the outcome
   * is already proven by polling. Throwing keeps the route closed.
   */
  verifyWebhook(): VerifiedWebhook {
    throw new GatewayError(
      'Viva Cloud Terminal: Webhook-Signatur ist nicht dokumentiert — das Ergebnis wird über Session-Polling geprüft.',
    );
  },
};

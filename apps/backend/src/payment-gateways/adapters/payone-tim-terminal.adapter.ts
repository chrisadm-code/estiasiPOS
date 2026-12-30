import { createHash, createHmac, randomUUID } from 'crypto';
import {
  GatewayError,
  type CreatePaymentInput,
  type CreatePaymentResult,
  type GatewayContext,
  type PaymentGatewayAdapter,
  type RefundInput,
  type RefundRemoteStatus,
  type RemoteStatus,
  type RefundResult,
  type TestOutcome,
  type VerifiedWebhook,
} from './adapter';
import { gatewayFetch } from './http';

// PAYONE Terminal-Weg über die Worldline TIM Terminal API (v2, Nexo Retailer
// 5.1). Das ist der servergetriebene ECR-Pfad: die Kasse dispatcht den Sale
// per REST an ein beim Merchant verbundenes Terminal, das Ergebnis kommt als
// Nexo-Payload zurück oder wird über den Transaktionsstatus-Endpunkt
// nachgelesen. Kein Browser-Handoff, keine App — daher wie der Viva Cloud
// Terminal Adapter auch von einer Desktop-Kasse aus nutzbar.
//
// Shapes stammen aus der veröffentlichten OpenAPI-Spezifikation (openapi
// 3.1.1, "Terminal API (v2)", Version 5.1-WL2.1.5, abgerufen 2026-12-30 von
// https://docs.instore.worldline-solutions.com/terminal-api/api-reference/) —
// dieselbe Spec, die PAYONE hinter "Terminal API" nutzt, weil PAYONE (eine
// Worldline-Gesellschaft) das Terminal über TIM anbindet.
//
// Endpunkte (alle unter /api/v2/merchants/{umid}, Bearer-JWT laut Spec):
//   GET  .../terminals/{utid}/../ GET /merchants/{umid}        → verbundene Terminals
//   POST .../terminals/{utid}/payments/sync                    → Sale/Refund/Reversal (Nexo, sync, 4 min Timeout)
//   POST .../terminals/{utid}/payments                         → async, 202 + Ergebnis per WebhookUrl
//   POST .../terminals/{utid}/payments/abort                   → laufende Transaktion abbrechen
//   GET  .../transactions/{transactionId}/status               → Zustand + aufgezeichnete Nexo-Antwort
//
// Wesentliche Spec-Regeln, die dieser Adapter einhält:
//   - Header.ExchangeIdentification MUSS eine UUID sein; ein Wert benennt pro
//     Merchant GENAU EINE Transaktion. Wiederholtes Senden mit demselben Wert
//     startet KEINE zweite Transaktion — der Adapter nutzt das als
//     Idempotenz: dieselbe Bezahl-Referenz erzeugt Deterministisch dieselbe
//     UUID, ein Retry kann also nie doppelt abbuchen.
//   - Header.SalesSystemInfo ist Pflicht (IntegratorId + SaleSoftware).
//   - "status" eines Async-Acks (ACCEPTED/PROCESSING/PROCESSED) ist ein
//     Zustellstatus, NIEMALS ein Zahlungsausgang. Der Ausgang kommt nur aus
//     der Nexo-Antwort (PaymentResponse) — genau das implementiert
//     fetchStatus.
//   - Beträge sind Dezimalbeträge (TotalAmount: 104.11), nicht Minor Units.
//
// Authentifizierung: PAYONE signiert Requests der Commerce Platform mit
// GCS v1HMAC (HMAC-SHA256 über method/content-type/date/idempotence-key/
// request-path, Authorization: GCS v1HMAC:<apiKeyId>:<base64sigsig>) —
// dokumentiert unter developer.payone.com/en/integration/api-developer-guide/
// manual-authentication. Die exakte Bindung dieser Signierung auf die TIM-
// Endpunkte (vs. ein JWT aus einem PAYONE-Token-Endpunkt) ist in der
// öffentlich zugänglichen Doku nicht abschließend belegt; solange keine
// Sandbox-Validierung möglich ist (kein PAYONE-Partner-Zugang, siehe
// limitations), unterstützt der Adapter beide Lesarten: GCS-Signierung mit
// apiKeyId+apiSecret ODER ein direkt hinterlegtes bearerToken.
//
// Docs:
//   https://docs.instore.worldline-solutions.com/terminal-api/api-reference/
//   https://docs.commerce.payone.com/
//   https://developer.payone.com/en/integration/api-developer-guide/manual-authentication

/** Nexo protocol version required by every request Header (TIM v2 spec). */
const PROTOCOL_VERSION = '5.1-WL2.1.5';
/** This integration identifies itself inside SalesSystemInfo. */
const INTEGRATOR_ID = 'EstiasiPOS';

const apiBase = (c: GatewayContext) =>
  // TEST maps onto Worldline's Integration environment, LIVE to production
  // (servers block of the TIM v2 spec).
  c.mode === 'TEST'
    ? 'https://api.terminal.iacc.global.worldline-solutions.com'
    : 'https://api.terminal.global.worldline-solutions.com';

/**
 * Deterministic UUID from our reference: ExchangeIdentification must be a
 * UUID and names exactly one transaction per merchant, so the same payment
 * reference ALWAYS produces the same transaction id. A retried createPayment
 * hits the spec's duplicate rule (200 OK, existing transaction is reported,
 * nothing is started twice) instead of double-charging.
 */
function exchangeIdFor(reference: string): string {
  const h = createHash('sha256').update(`payone-tim:${reference}`).digest('hex');
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    // set version 4 and variant bits so validators accept the value
    `4${h.slice(13, 16)}`,
    `8${h.slice(17, 20)}`,
    h.slice(20, 32),
  ].join('-');
}

/**
 * GCS v1HMAC signing exactly as PAYONE documents manual authentication:
 * subject = method \n content-type \n date [\n x-gcs-idempotence-key:value] \n
 * request-path, HMAC-SHA256 with the API secret, base64-encoded. A timestamp
 * older than 5 min is rejected, so the date is always generated now.
 */
function gcsHeaders(
  ctx: GatewayContext,
  method: 'GET' | 'POST',
  path: string,
  idempotenceKey?: string,
): Record<string, string> {
  const apiKeyId = ctx.credentials.apiKeyId ?? '';
  const apiSecret = ctx.credentials.apiSecret ?? '';
  const date = new Date().toUTCString();
  const contentType = method === 'POST' ? 'application/json' : '';
  const parts = [method, contentType, date];
  if (idempotenceKey) {
    parts.push(`x-gcs-idempotence-key:${idempotenceKey}`);
  }
  parts.push(path);
  const signature = createHmac('sha256', apiSecret)
    .update(parts.join('\n'))
    .digest('base64');
  const headers: Record<string, string> = {
    Date: date,
    Authorization: `GCS v1HMAC:${apiKeyId}:${signature}`,
  };
  if (idempotenceKey) headers['X-GCS-Idempotence-Key'] = idempotenceKey;
  return headers;
}

/**
 * Auth headers for a TIM call. bearerToken (if set) wins: it is the escape
 * hatch for the not-yet-validated auth binding — a token a partner can paste
 * for sandbox tests. Otherwise the GCS-signed variant is used.
 */
function timHeaders(
  ctx: GatewayContext,
  method: 'GET' | 'POST',
  path: string,
  idempotenceKey?: string,
): Record<string, string> {
  const bearer = ctx.credentials.bearerToken?.trim();
  if (bearer) return { Authorization: `Bearer ${bearer}` };
  return gcsHeaders(ctx, method, path, idempotenceKey);
}

const requireCredentials = (ctx: GatewayContext) => {
  if (ctx.credentials.bearerToken?.trim()) return;
  if (!ctx.credentials.apiKeyId?.trim() || !ctx.credentials.apiSecret?.trim()) {
    throw new GatewayError(
      'PAYONE TIM: Es fehlen die Zugangsdaten. Entweder API Key ID + API Secret (GCS-Signierung) oder ein bearerToken hinterlegen.',
    );
  }
};

/** Mandatory per spec: IntegratorId + at least one SaleSoftware entry. */
function salesSystemInfo() {
  return {
    IntegratorId: INTEGRATOR_ID,
    SaleSoftware: [
      {
        Type: 'ECR',
        SubTypeInformation: 'Checkout',
        Identification: {
          ProviderIdentification: 'EstiasiPOS',
          Identification: 'EstiasiPOS',
          SerialNumber: 'n/a',
        },
        Status: { VersionNumber: '1.0.0' },
      },
    ],
  };
}

interface NexoHeader {
  MessageFunction?: string;
  ExchangeIdentification?: string;
}

interface NexoTransactionDetails {
  Currency?: string;
  TotalAmount?: number | string;
}

interface NexoPaymentResponse {
  SaleTransactionIdentification?: { TransactionReference?: string };
  RetailerPaymentResult?: {
    RequestedTransaction?: {
      TransactionDetails?: NexoTransactionDetails;
      MerchantReferenceData?: string | number | null;
    };
  };
}

interface NexoResponseBlock {
  Response?: { Response?: string };
  TransactionResponse?: {
    AuthorisationResult?: {
      ResponseToAuthorisation?: { Response?: string };
    };
  };
  PaymentResponse?: NexoPaymentResponse;
}

interface NexoReversalResponse {
  Response?: { Response?: string };
}

interface SaleToPOIServiceResponse {
  Header?: NexoHeader;
  ServiceResponse?: NexoResponseBlock & NexoReversalResponse;
}

/** The `{data, requestId}` envelope TIM v2 wraps every success payload in. */
interface TimEnvelope {
  data?: unknown;
  requestId?: string;
  message?: string | null;
  transactionId?: string;
  status?: string;
}

interface MerchantConnections {
  umid?: string;
  connectedTerminals?: { utid?: string; status?: string }[];
}

const parseAmount = (v: number | string | undefined): number => {
  if (v === undefined) return 0;
  // Decimal amounts at the terminal; our contract runs in minor units.
  const n = typeof v === 'number' ? v : Number.parseFloat(v);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

const amountDecimal = (minor: number): number =>
  Math.round(minor) / 100;

/** True when the Nexo answer says the transaction was approved and captured. */
function isApproved(block: NexoResponseBlock): boolean {
  const outer = block.Response?.Response;
  const auth =
    block.TransactionResponse?.AuthorisationResult?.ResponseToAuthorisation
      ?.Response;
  return (
    (outer === 'Successful' || outer === undefined) &&
    (auth ? auth === 'Approved' : outer === 'Successful')
  );
}

/** Extract the inner Nexo response, wherever the envelope put it. */
function nexoOf(env: unknown): SaleToPOIServiceResponse | null {
  if (!env || typeof env !== 'object') return null;
  const e = env as TimEnvelope;
  const d = e.data as
    | SaleToPOIServiceResponse
    | { SaleToPOIServiceResponse?: SaleToPOIServiceResponse }
    | null
    | undefined;
  if (!d) return null;
  if ('SaleToPOIServiceResponse' in d && d.SaleToPOIServiceResponse) {
    return d.SaleToPOIServiceResponse;
  }
  if ((d as SaleToPOIServiceResponse).ServiceResponse) {
    return d as SaleToPOIServiceResponse;
  }
  return null;
}

/** Resolve the UTID: pinned credential, else the first connected terminal. */
async function resolveTerminalUmid(
  ctx: GatewayContext,
  umid: string,
): Promise<{ utid: string; pinned: boolean }> {
  const pinned = ctx.credentials.terminalId?.trim();
  if (pinned) return { utid: pinned, pinned: true };
  const m = await gatewayFetch<TimEnvelope>(
    `${apiBase(ctx)}/api/v2/merchants/${encodeURIComponent(umid)}`,
    { headers: timHeaders(ctx, 'GET', `/api/v2/merchants/${encodeURIComponent(umid)}`) },
  );
  const conn = (m?.data ?? m) as MerchantConnections | null;
  const list = Array.isArray(conn?.connectedTerminals)
    ? conn!.connectedTerminals!
    : [];
  const first = list[0]?.utid;
  if (!first) {
    throw new GatewayError(
      'PAYONE TIM: für diesen UMID ist kein Terminal mit der Cloud verbunden. Terminal verbinden oder die UTID in der Connection eintragen.',
    );
  }
  return { utid: first, pinned: false };
}

const paymentsPath = (umid: string, utid: string) =>
  `/api/v2/merchants/${encodeURIComponent(umid)}/terminals/${encodeURIComponent(utid)}/payments/sync`;

function nexoHeader(exchangeId: string): Record<string, unknown> {
  return {
    MessageFunction: 'SaleFinancialServiceRequest',
    ProtocolVersion: PROTOCOL_VERSION,
    ExchangeIdentification: exchangeId,
    CreationDateTime: new Date().toISOString(),
    InitiatingParty: { Identification: INTEGRATOR_ID, Type: 'Merchant' },
    SalesSystemInfo: salesSystemInfo(),
  };
}

export const payoneTimTerminalAdapter: PaymentGatewayAdapter & {
  /** Extra beyond the shared contract: abort a transaction still running on the terminal. */
  abortPayment(
    ctx: GatewayContext,
    providerRef: string,
    reason?: string,
  ): Promise<boolean>;
  refund(ctx: GatewayContext, input: RefundInput): Promise<RefundResult>;
  fetchRefundStatus(
    ctx: GatewayContext,
    providerRefundId: string,
  ): Promise<RefundRemoteStatus>;
} = {
  key: 'payone-tim-terminal',
  name: 'PAYONE Terminal (TIM / Worldline)',
  docsUrl: 'https://docs.instore.worldline-solutions.com/terminal-api/api-reference/',
  integration:
    'Worldline TIM Terminal API v2 (Nexo 5.1): serverseitiger Sale an ein cloudverbundenes Terminal, Ergebnis aus der Nexo-Antwort bzw. dem Transaktionsstatus-Endpunkt.',
  hostedCheckout: false,
  limitations: [
    'END-TO-END-VALIDIERUNG OFFEN: es existiert kein PAYONE-Partner-/Zugang, daher konnte weder die GCS-v1HMAC-Signierung gegen die TIM-Endpunkte noch ein echter Sale an einem Terminal getestet werden. Solange: bearerToken-Feld als Übergangslösung für Sandbox-Tests.',
    'Webhook-Signatur des TIM-nexoResponse-Callbacks ist in der öffentlich zugänglichen Spec nicht dokumentiert — verifyWebhook lehnt bewusst ab; der Ausgang wird über den Transaktionsstatus-Endpunkt server-to-server nachgewiesen.',
    'Der Adapter implementiert die SYNC-Variante von /payments/sync: die HTTP-Verbindung bleibt bis 4 Minuten offen. Ein Timeout bedeutet NICHT „abgelehnt“ — fetchStatus liest den Transaktionsstatus nach (Spec: NO_RESPONSE_FROM_TERMINAL kann nachträglich noch PROCESSED werden).',
    'Refunds laufen als referenzierter Nexo-Refund über TransactionType=Refund mit OriginalTransaction; ein nicht referenzierter Refund (Karte physisch vorlegen ohne Originalbeleg) ist bewusst nicht angeboten.',
    'IRIS/griechische Bezahlarten sind hier nicht vorgesehen: TIM ist der deutschsprachige PAYONE-Weg; die IRIS-Auswahl bleibt beim Viva-Adapter.',
    'Tipping (TipRequest), Pre-Authorisation, DCC und CardAcquisition sind nicht implementiert — nur direkter Sale, Refund, Reversal/Abort und Statusabfrage.',
  ],
  fields: [
    {
      key: 'apiKeyId',
      label: 'API Key ID',
      secret: false,
      required: true,
      help: 'PAYONE Commerce Portal → API-Client-Zugangsdaten (API Key ID). Wird für die GCS-v1HMAC-Signierung gebraucht — außer, ein bearerToken ist hinterlegt. (Validierung gegen die Sandbox steht noch aus.)',
      validate: (v) => (v.trim() === '' && true ? null : null),
    },
    {
      key: 'apiSecret',
      label: 'API Secret',
      secret: true,
      required: false,
      help: 'Zum API Key ID gehörendes Secret (nur einmal sichtbar). Nur nötig, wenn ohne bearerToken gearbeitet wird.',
    },
    {
      key: 'bearerToken',
      label: 'Bearer Token (optional, für Sandbox-Tests)',
      secret: true,
      required: false,
      help: 'Übergangslösung, solange die exakte Auth-Bindung von PAYONE auf die TIM-Endpunkte nicht partnerschaftlich validiert werden konnte: ein manuell erzeugtes JWT wird 1:1 als Authorization: Bearer gesendet.',
    },
    {
      key: 'merchantId',
      label: 'UMID (Merchant ID)',
      secret: false,
      required: true,
      help: 'Die Unique-Merchant-ID aus dem PAYONE-/Worldline-Portal; Pfadsegment {umid} aller TIM-Endpunkte.',
      validate: (v) =>
        v.trim() === '' ? 'UMID darf nicht leer sein' : null,
    },
    {
      key: 'terminalId',
      label: 'UTID (Terminal ID)',
      secret: false,
      required: false,
      help: 'Optional. Leer = das erste mit der Cloud verbundene Terminal wird automatisch verwendet (Verbindungstest listet alle).',
    },
  ],

  /**
   * Proves the credentials are accepted AND which terminals are connected —
   * the two failure modes a POS cannot tell apart on its own. Mirrors the
   * merchant endpoint's own promise ("verify a terminal is connected before
   * sending requests").
   */
  async testConnection(ctx): Promise<TestOutcome> {
    try {
      requireCredentials(ctx);
      const umid = ctx.credentials.merchantId?.trim();
      if (!umid) throw new GatewayError('PAYONE TIM: UMID fehlt.');
      const path = `/api/v2/merchants/${encodeURIComponent(umid)}`;
      const env = await gatewayFetch<TimEnvelope>(`${apiBase(ctx)}${path}`, {
        headers: timHeaders(ctx, 'GET', path),
      });
      const conn = (env?.data ?? env) as MerchantConnections | null;
      const list = Array.isArray(conn?.connectedTerminals)
        ? conn!.connectedTerminals!
        : [];
      if (list.length === 0) {
        return {
          ok: true,
          message:
            'Zugangsdaten akzeptiert, aber kein Terminal mit der Cloud verbunden. Terminal verbinden, sonst kann kein Sale zugestellt werden.',
        };
      }
      const ids = list
        .map((t) => t.utid ?? '(ohne UTID)')
        .slice(0, 5)
        .join(', ');
      return {
        ok: true,
        message: `Zugangsdaten akzeptiert. ${list.length} verbundene(s) Terminal(s): ${ids}`,
      };
    } catch (e) {
      return { ok: false, message: (e as Error).message };
    }
  },

  /**
   * Sends a direct CardPayment as a synchronous Nexo request. The transaction
   * id (ExchangeIdentification) is derived DETERMINISTICALLY from our
   * reference, so a retry can never start a second transaction (spec
   * duplicate rule). The outcome is NOT decided here: the caller learns
   * "dispatched/answered" and fetchStatus proves the result server-to-server.
   */
  async createPayment(ctx, input): Promise<CreatePaymentResult> {
    requireCredentials(ctx);
    if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
      throw new GatewayError(
        'PAYONE TIM: Betrag muss ein positiver Integer in Minor Units sein.',
      );
    }
    const umid = ctx.credentials.merchantId?.trim();
    if (!umid) throw new GatewayError('PAYONE TIM: UMID fehlt.');
    const { utid } = await resolveTerminalUmid(ctx, umid);

    const exchangeId = exchangeIdFor(input.reference);
    const path = paymentsPath(umid, utid);
    const nexo = {
      SaleToPOIServiceRequest: {
        Header: {
          ...nexoHeader(exchangeId),
          ...(input.notifyUrl
            ? { WebhookUrl: input.notifyUrl }
            : {}),
        },
        ServiceRequest: {
          Environment: {
            POI: { Identification: { Identification: utid } },
          },
          ServiceContent: 'FinancialPaymentRequest',
          PaymentRequest: {
            PaymentTransaction: {
              TransactionType: 'CardPayment',
              TransactionIdentification: {
                TransactionDateTime: new Date().toISOString(),
                // Our reference so the terminal receipt and the payment row
                // name the same thing.
                TransactionReference: input.reference,
              },
              TransactionDetails: {
                Currency: input.currency.toUpperCase(),
                TotalAmount: amountDecimal(input.amountMinor),
              },
              MerchantReferenceData: input.reference,
            },
          },
        },
      },
    };
    // Idempotence key mirrors the exchange id: a transported retry collapses
    // at PAYONE the same way a duplicated ExchangeIdentification collapses at
    // the terminal.
    await gatewayFetch<unknown>(`${apiBase(ctx)}${path}`, {
      method: 'POST',
      headers: timHeaders(ctx, 'POST', path, exchangeId),
      body: JSON.stringify(nexo),
      // The sync endpoint holds the connection up to 4 minutes while the
      // guest completes the payment; give the fetch the same headroom plus a
      // little margin.
      timeoutMs: 244_000,
    });
    return { providerRef: exchangeId, checkoutUrl: null };
  },

  /**
   * Reads the outcome from GET /transactions/{transactionId}/status. The spec
   * is explicit that a delivery status is never a payment outcome: ACCEPTED/
   * PROCESSING/NO_RESPONSE_FROM_TERMINAL map to PENDING here, and only the
   * recorded Nexo PaymentResponse can turn a transaction into PAID/FAILED.
   */
  async fetchStatus(ctx, providerRef): Promise<RemoteStatus> {
    requireCredentials(ctx);
    const umid = ctx.credentials.merchantId?.trim();
    if (!umid) throw new GatewayError('PAYONE TIM: UMID fehlt.');
    if (!providerRef) {
      throw new GatewayError(
        'PAYONE TIM: keine Transaktions-ID (ExchangeIdentification) zum Nachschlagen.',
      );
    }
    const path = `/api/v2/merchants/${encodeURIComponent(umid)}/transactions/${encodeURIComponent(providerRef)}/status`;
    const env = await gatewayFetch<TimEnvelope>(`${apiBase(ctx)}${path}`, {
      headers: timHeaders(ctx, 'GET', path),
    });

    const nexo = nexoOf(env);
    if (!nexo?.ServiceResponse) {
      // No recorded Nexo answer yet: the request may still be queued at the
      // terminal, or the sync call timed out while the guest keeps paying.
      return {
        state: 'PENDING',
        paidMinor: 0,
        requestedMinor: 0,
        currency: 'EUR',
        providerMessage:
          (env?.status ?? env?.message) ?? null,
      };
    }
    const block = nexo.ServiceResponse;
    const details =
      block.PaymentResponse?.RetailerPaymentResult?.RequestedTransaction
        ?.TransactionDetails;
    const requested = parseAmount(details?.TotalAmount);
    const currency = details?.Currency ?? 'EUR';
    const approved = isApproved(block);
    return {
      state: approved ? 'PAID' : 'FAILED',
      // TIM sells cards, not IRIS rails.
      paymentMethod: 'CARD',
      paidMinor: approved ? requested : 0,
      requestedMinor: requested,
      currency,
      reference:
        (block.PaymentResponse?.RetailerPaymentResult?.RequestedTransaction
          ?.MerchantReferenceData as string | undefined) ?? null,
      providerPaymentId:
        block.PaymentResponse?.SaleTransactionIdentification
          ?.TransactionReference ?? null,
      providerEventCode: nexo.Header?.ExchangeIdentification ?? null,
      providerMessage: approved
        ? null
        : // The decline reason lives on the authorisation result; the outer
          // Response stays "Successful" even for a declined payment, so the
          // auth wording wins whenever it exists.
          (block.TransactionResponse?.AuthorisationResult
            ?.ResponseToAuthorisation?.Response ??
          block.Response?.Response ??
          null),
    };
  },

  /**
   * Referenced refund: a Nexo Refund pointing at the ORIGINAL transaction via
   * TransactionReference (the composite terminal reference recorded on the
   * payment as providerPaymentId). Reuses the same deterministic
   * ExchangeIdentification scheme as payments, namespaced by the refund
   * reference, so a retried refund collapses to one too.
   */
  async refund(ctx, input: RefundInput): Promise<RefundResult> {
    requireCredentials(ctx);
    const umid = ctx.credentials.merchantId?.trim();
    if (!umid) throw new GatewayError('PAYONE TIM: UMID fehlt.');
    if (!input.providerPaymentId) {
      throw new GatewayError(
        'PAYONE TIM: Refund ohne die Transaktionsreferenz des Originals ist nicht möglich.',
      );
    }
    const { utid } = await resolveTerminalUmid(ctx, umid);
    const exchangeId = exchangeIdFor(input.reference);
    const path = paymentsPath(umid, utid);
    const nexo = {
      SaleToPOIServiceRequest: {
        Header: nexoHeader(exchangeId),
        ServiceRequest: {
          Environment: {
            POI: { Identification: { Identification: utid } },
          },
          ServiceContent: 'FinancialPaymentRequest',
          PaymentRequest: {
            PaymentTransaction: {
              TransactionType: 'Refund',
              TransactionIdentification: {
                TransactionDateTime: new Date().toISOString(),
                TransactionReference: input.reference,
              },
              OriginalTransaction: {
                TransactionIdentification: {
                  TransactionDateTime: new Date().toISOString(),
                  TransactionReference: input.providerPaymentId,
                },
              },
              TransactionDetails: {
                Currency: input.currency.toUpperCase(),
                TotalAmount: amountDecimal(input.amountMinor),
              },
            },
          },
        },
      },
    };
    const env = await gatewayFetch<TimEnvelope>(`${apiBase(ctx)}${path}`, {
      method: 'POST',
      headers: timHeaders(ctx, 'POST', path, exchangeId),
      body: JSON.stringify(nexo),
      timeoutMs: 244_000,
    });
    const nexo2 = nexoOf(env);
    const response = nexo2?.ServiceResponse?.Response?.Response;
    if (response && response !== 'Successful') {
      throw new GatewayError(
        `PAYONE TIM: Refund abgelehnt (${response}).`,
      );
    }
    return { providerRefundId: exchangeId, state: 'PENDING' };
  },

  /**
   * Refund status: TIM reports the recorded outcome of the refund request on
   * the same transaction-status endpoint, keyed by its ExchangeIdentification.
   */
  async fetchRefundStatus(ctx, providerRefundId): Promise<RefundRemoteStatus> {
    requireCredentials(ctx);
    const umid = ctx.credentials.merchantId?.trim();
    if (!umid) throw new GatewayError('PAYONE TIM: UMID fehlt.');
    const path = `/api/v2/merchants/${encodeURIComponent(umid)}/transactions/${encodeURIComponent(providerRefundId)}/status`;
    const env = await gatewayFetch<TimEnvelope>(`${apiBase(ctx)}${path}`, {
      headers: timHeaders(ctx, 'GET', path),
    });
    const nexo = nexoOf(env);
    const response = nexo?.ServiceResponse?.Response?.Response;
    if (response === 'Successful') {
      return { providerRefundId, state: 'DONE' };
    }
    if (nexo?.ServiceResponse) {
      return { providerRefundId, state: 'FAILED' };
    }
    return { providerRefundId, state: 'PENDING' };
  },

  /**
   * Abort a payment still running on the terminal (SaleToPOIAbort against the
   * original ExchangeIdentification). Beyond the shared contract on purpose:
   * the POS-facing cancel() lives at the service layer.
   */
  async abortPayment(ctx, providerRef, reason): Promise<boolean> {
    requireCredentials(ctx);
    const umid = ctx.credentials.merchantId?.trim();
    if (!umid) throw new GatewayError('PAYONE TIM: UMID fehlt.');
    const { utid } = await resolveTerminalUmid(ctx, umid);
    const path = `/api/v2/merchants/${encodeURIComponent(umid)}/terminals/${encodeURIComponent(utid)}/payments/abort`;
    const nexo = {
      SaleToPOIAbort: {
        Header: {
          MessageFunction: 'Abort',
          ProtocolVersion: PROTOCOL_VERSION,
          ExchangeIdentification: randomUUID(),
          CreationDateTime: new Date().toISOString(),
          InitiatingParty: { Identification: INTEGRATOR_ID, Type: 'Merchant' },
          SalesSystemInfo: salesSystemInfo(),
        },
        Abort: {
          Environment: {
            POI: { Identification: { Identification: utid } },
          },
          SystemAbort: {
            ExchangeIdentification: providerRef,
            AbortReason: reason ?? 'MerchantCancellation',
          },
        },
      },
    };
    await gatewayFetch<unknown>(`${apiBase(ctx)}${path}`, {
      method: 'POST',
      headers: timHeaders(ctx, 'POST', path),
      body: JSON.stringify(nexo),
    });
    return true;
  },

  /**
   * The spec publishes the async nexoResponse webhook but no signature
   * scheme. Inventing one would be worse than not accepting the callback:
   * the payment outcome is proven by fetchStatus against PAYONE's
   * transaction-status endpoint. Throwing keeps the route closed, exactly
   * like the Viva Cloud Terminal adapter.
   */
  verifyWebhook(): VerifiedWebhook {
    throw new GatewayError(
      'PAYONE TIM: Die Webhook-Signatur des nexoResponse-Callbacks ist nicht dokumentiert — das Ergebnis wird über GET /transactions/{id}/status server-to-server geprüft.',
    );
  },
};

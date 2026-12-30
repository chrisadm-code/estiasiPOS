// Country -> gateway catalog (built-in rows). Data only: payment behaviour
// comes from the adapter named in `adapter`, never from this file, so a
// provider can be added, retired or re-pointed here without touching payment
// logic. At start-up these rows are written to payment_gateway_catalog; an
// administrator can switch them off or add their own "custom" rows there.
//
// RESEARCH RECORD - 2026-11-05. Selection criteria: (1) offers a hosted
// checkout or payment-link API usable without handling card data; (2) is an
// established acquirer/aggregator that serves merchants in that country
// according to its own documentation or its regulator; (3) breadth of
// documented developer APIs. The order is NOT a ranking. Vendor documents
// were read for Stripe and Cashfree (the two with adapters);
// the others were checked only for country availability from the sources
// below and have no adapter, so they are listed for reference and are not
// presented as working integrations.
export interface CatalogSeed {
  key: string;
  name: string;
  countries: string[];
  integration: string;
  docsUrl: string;
  adapter: string | null;
  notes?: string;
  sources: string[];
  active?: boolean;
}

export const RESEARCHED_AT = '2026-11-05';

const S = {
  stripeCheckout: 'https://docs.stripe.com/api/checkout/sessions/create',
  stripeWh: 'https://docs.stripe.com/webhooks',
  cashfree:
    'https://www.cashfree.com/docs/api-reference/payments/latest/payment-links/create-payment-link',
  rbi: 'https://www.business-standard.com/finance/news/payu-secures-final-rbi-approval-as-online-payment-aggregator-125051301470_1.html',
  ccavenue:
    'https://www.ccavenue.com/pr/infibeam-avenues-receives-rbis-final-authorisation-for-payment-aggregator-licence',
  phonepe: 'https://developer.phonepe.com/payment-gateway',
  braintree:
    'https://support.wix.com/en/article/setting-up-braintree-as-a-payment-gateway',
  paycomet: 'https://paycomet.com/en/payment-methods/spain',
  redsys: 'https://docs.monei.com/onboarding/connect-redsys-tpv-virtual/',
  vivaAppToApp:
    'https://developer.viva.com/apis-for-point-of-sale/card-terminal-apps/android-app/sale/',
  vivaFiscal:
    'https://developer.viva.com/viva-fiscalisation/getting-started/demo-setup/',
  vivaDemoSetup:
    'https://developer.viva.com/getting-started/account-registration-sign-in/',
  vivaCloudTerminal:
    'https://developer.viva.com/apis-for-point-of-sale/card-terminals-devices/rest-api/',
  vivaPosCredentials:
    'https://developer.viva.com/getting-started/find-your-account-credentials/pos-apis-credentials/',
};

const NO_ADAPTER = 'No EstiasiPOS integration yet: listed for reference only.';

export const BUILTIN_CATALOG: CatalogSeed[] = [
  {
    key: 'cashfree',
    name: 'Cashfree Payments',
    countries: ['IN'],
    integration: 'Hosted Payment Link',
    docsUrl: S.cashfree,
    adapter: 'cashfree',
    notes: 'Needs the payer phone number for each link.',
    sources: [S.cashfree],
  },
  {
    key: 'payu',
    name: 'PayU',
    countries: ['IN'],
    integration: 'Hosted checkout',
    docsUrl: 'https://docs.payu.in/',
    adapter: null,
    notes: NO_ADAPTER,
    sources: [S.rbi],
  },
  {
    key: 'ccavenue',
    name: 'CCAvenue',
    countries: ['IN'],
    integration: 'Hosted checkout',
    docsUrl: 'https://www.ccavenue.com/',
    adapter: null,
    notes: NO_ADAPTER,
    sources: [S.ccavenue],
  },
  {
    key: 'billdesk',
    name: 'BillDesk',
    countries: ['IN'],
    integration: 'Hosted checkout',
    docsUrl: 'https://www.billdesk.com/',
    adapter: null,
    notes:
      NO_ADAPTER +
      ' RBI authorisation date was not confirmed from a primary source.',
    sources: [
      'https://www.medianama.com/2023/02/223-full-list-who-is-and-isnt-allowed-to-operate-as-a-payment-aggregator-in-india/',
    ],
  },
  {
    key: 'phonepe',
    name: 'PhonePe Payment Gateway',
    countries: ['IN'],
    integration: 'Hosted checkout / payment links',
    docsUrl: S.phonepe,
    adapter: null,
    notes:
      NO_ADAPTER +
      ' Off by default: onboarding requirements were not confirmed.',
    sources: [S.phonepe],
    active: false,
  },
  {
    key: 'stripe',
    name: 'Stripe',
    countries: ['US', 'GB', 'ES', 'GR'],
    integration: 'Hosted Checkout page',
    docsUrl: 'https://docs.stripe.com/payments/checkout',
    adapter: 'stripe',
    notes:
      'Not listed for India: Stripe availability there was limited/invite-only in the sources checked.',
    sources: [
      S.stripeCheckout,
      S.stripeWh,
      'https://wise.com/us/blog/stripe-international',
    ],
  },
  {
    key: 'stripe-terminal',
    name: 'Stripe Terminal (Kartenterminal)',
    countries: ['US', 'GB', 'ES', 'GR'],
    integration: 'In-person card-present payment on a Stripe reader',
    docsUrl: 'https://docs.stripe.com/terminal',
    adapter: 'stripe-terminal',
    notes:
      'Card present on a physical reader: the POS creates the PaymentIntent, the browser connects the reader with a one-time connection token, settlement is proven server-to-server. Reader availability per country must be checked in the Stripe dashboard before going live.',
    sources: [
      'https://docs.stripe.com/terminal',
      'https://docs.stripe.com/api/payment_intents/create',
      'https://docs.stripe.com/terminal/features/connect',
    ],
  },
  {
    key: 'viva',
    name: 'Viva.com Terminal (Griechenland)',
    countries: ['GR'],
    integration:
      'Viva.com Terminal App-to-App (in-person on the same Android device)',
    docsUrl: S.vivaAppToApp,
    adapter: 'viva',
    notes:
      'NSP-Anbindung für myDATA Typ 7/8: die Terminal-App liefert aadeProviderSignature + aadeTransactionId. Demo-Umgebung: demo.vivapayments.com (2FA-Code 111111). Fiscal-Flags pro Merchant werden von Viva freigeschaltet (Merchant ID + AFM an support@viva.com). Refunds am Terminal sind in der Demo-Umgebung laut Viva-Doku nicht funktional.',
    sources: [S.vivaAppToApp, S.vivaFiscal, S.vivaDemoSetup],
  },
  {
    key: 'nexi',
    name: 'Nexi XPay (IRIS)',
    countries: ['GR'],
    integration: 'Nexi XPay Hosted Payment Page, auf IRIS beschränkt',
    docsUrl:
      'https://developer.nexigroup.com/xpaygreece/en-EU/docs/iris-payments/',
    adapter: 'nexi',
    notes:
      'IRIS ist bei Nexi fuer alle griechischen XPay-Merchants automatisch aktiv (kein separates Onboarding wie bei Karten-Circuits). Die HPP wird mit paymentService=IRIS erzeugt, damit die Seite nur IRIS anbietet; das tatsaechliche Instrument bestaetigt GET /orders/{orderId} ueber paymentCircuit=IRIS. IRIS ist reine Implicit-Capture (keine Pre-Auth). Nexi signiert Notifications nicht — sie gelten nur als Ausloeser, gebucht wird ausschliesslich nach dem serverseitigen Statusabruf mit dem API-Key. Test: oeffentlicher IRIS-Test-Key von Nexi, Simulator test-iris.dias.com.gr. Keine AADE-Signaturfelder (anders als Viva-Terminals).',
    sources: [
      'https://developer.nexigroup.com/xpaygreece/en-EU/docs/iris-payments/',
      'https://developer.nexigroup.com/xpaygreece/en-EU/api/',
      'https://developer.nexigroup.com/xpaygreece/en-EU/docs/test-environment/',
    ],
  },
  {
    key: 'viva-cloud-terminal',
    name: 'Viva.com Cloud Terminal (Griechenland)',
    countries: ['GR'],
    integration:
      'Viva Cloud Terminal REST (EFT POS) — serverseitiger Sale, Session-Polling',
    docsUrl: S.vivaCloudTerminal,
    adapter: 'viva-cloud-terminal',
    notes:
      'Serverseitiger Weg ohne Browser-Handoff: der Sale geht per REST an ein registriertes Terminal, das Ergebnis kommt über Session-Polling. Damit auch von einer Desktop-Kasse nutzbar, wo App-to-App nicht funktionieren kann. Braucht die „POS APIs Credentials" (NICHT die Smart Checkout Credentials — die lehnt /ecr/v1/* mit HTTP 401 ab) und ein aktives, in der Viva.com Terminal App angemeldetes Gerät. IRIS wird über paymentMethod=IRIS vorausgewählt; das tatsächliche Instrument bestätigt die Session über bankId=NET_IRIS.',
    sources: [S.vivaCloudTerminal, S.vivaPosCredentials],
  },
  {
    key: 'payone-tim-terminal',
    name: 'PAYONE Terminal (TIM / Worldline)',
    countries: ['DE', 'AT'],
    integration:
      'Worldline TIM Terminal API v2 (Nexo 5.1) — serverseitiger Sale an ein cloudverbundenes Terminal',
    docsUrl:
      'https://docs.instore.worldline-solutions.com/terminal-api/api-reference/',
    adapter: 'payone-tim-terminal',
    notes:
      'Der servergetriebene Weg zum PAYONE-Terminal: die Kasse dispatcht den Sale per REST (Nexo Retailer 5.1) an ein bei TIM/TCC angemeldetes Terminal, das Ergebnis kommt als Nexo-Antwort oder über GET /transactions/{id}/status. Kein Browser-Handoff, damit auch von einer Desktop-Kasse nutzbar. Beträge gehen als Dezimalbeträge (TotalAmount); die Transaktions-ID (ExchangeIdentification) wird deterministisch aus der Bezahl-Referenz erzeugt, damit ein Retry nie doppelt abbucht. NOCH OFFEN: End-to-End-Validierung gegen die PAYONE-Sandbox (kein Partner-Zugang) — Auth-Bindung (GCS v1HMAC vs. JWT) und echte Terminalflüsse sind bis dahin unbestätigt.',
    sources: [
      'https://docs.instore.worldline-solutions.com/terminal-api/api-reference/',
      'https://docs.commerce.payone.com/',
      'https://developer.payone.com/en/integration/api-developer-guide/manual-authentication',
    ],
  },
  {
    key: 'paypal-braintree',
    name: 'PayPal / Braintree',
    countries: ['US', 'GB'],
    integration: 'Hosted checkout / Drop-in',
    docsUrl: 'https://developer.paypal.com/braintree/docs',
    adapter: null,
    notes: NO_ADAPTER,
    sources: [S.braintree],
  },
  {
    key: 'paypal',
    name: 'PayPal',
    countries: ['ES'],
    integration: 'Hosted checkout',
    docsUrl: 'https://developer.paypal.com/docs/checkout/',
    adapter: null,
    notes: NO_ADAPTER,
    sources: [
      'https://developer.paypal.com/docs/checkout/advanced/eligibility',
    ],
  },
  {
    key: 'square',
    name: 'Square',
    countries: ['US'],
    integration: 'Hosted payment links',
    docsUrl: 'https://developer.squareup.com/docs',
    adapter: null,
    notes:
      NO_ADAPTER + ' Country availability was not re-verified in this pass.',
    sources: [],
  },
  {
    key: 'adyen',
    name: 'Adyen (IRIS Payment Link)',
    countries: ['GR'],
    integration: 'Adyen Checkout payment link, restricted to IRIS (A2A)',
    docsUrl: 'https://docs.adyen.com/payment-methods/iris/api-only',
    adapter: 'adyen',
    notes:
      'IRIS-only Link: allowedPaymentMethods=["iris"], Ergebnis über Link-Status-Polling + AUTHORISATION-Webhook (8-Feld-HMAC). Go-live erst nach IRIS-Freischaltung beim Customer Area (DIAS-Code + Merchant Account + Stores). Refunds noch ohne API-Weg.',
    sources: [
      'https://docs.adyen.com/payment-methods/iris/api-only',
      'https://docs.adyen.com/api-explorer/Checkout/70/post/paymentLinks',
      'https://www.adyen.com/the-latest/support-mandatory-instant-paments-in-greece-with-iris',
    ],
  },
  {
    key: 'worldpay',
    name: 'Worldpay',
    countries: ['US', 'GB'],
    integration: 'Hosted payment pages',
    docsUrl: 'https://developer.worldpay.com/',
    adapter: null,
    notes:
      NO_ADAPTER + ' Country availability was not re-verified in this pass.',
    sources: [],
  },
  {
    key: 'checkout-com',
    name: 'Checkout.com',
    countries: ['GB'],
    integration: 'Hosted payment links',
    docsUrl: 'https://www.checkout.com/docs',
    adapter: null,
    notes:
      NO_ADAPTER + ' UK headquartered; no merchant-country list was found.',
    sources: [],
  },
  {
    key: 'redsys',
    name: 'Redsys',
    countries: ['ES'],
    integration: 'TPV Virtual (redirect)',
    docsUrl: 'https://pagosonline.redsys.es/',
    adapter: null,
    notes: NO_ADAPTER + ' Needs a contract with a Spanish acquiring bank.',
    sources: [S.redsys],
  },
  {
    key: 'paycomet',
    name: 'PAYCOMET',
    countries: ['ES'],
    integration: 'Hosted payment page',
    docsUrl: 'https://docs.paycomet.com/',
    adapter: null,
    notes: NO_ADAPTER + ' Authorised by the Bank of Spain per its own site.',
    sources: [S.paycomet],
  },
];

/** Countries the built-in catalog covers, plus names for the picker. */
export const COUNTRY_NAMES: Record<string, string> = {
  IN: 'India',
  US: 'United States',
  GB: 'United Kingdom',
  ES: 'Spain',
  GR: 'Greece',
};

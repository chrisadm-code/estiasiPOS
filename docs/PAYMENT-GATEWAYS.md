# Online payment gateways

Settings → **Payments** connects a restaurant to a payment provider. Two shapes exist, and
which one you get depends on the provider: a **hosted payment link** the customer opens
(Stripe, Cashfree, Adyen), or a **card-present sale on a physical terminal** (Viva.com
app-to-app, Viva.com Cloud Terminal, Stripe Terminal). In the hosted case the customer pays
on the provider's own page and EstiasiPOS never sees or stores card numbers, CVVs or any card
data; in the terminal case the card data stays inside the reader or terminal app.

Cash, a card taken on a terminal you already run, and the gateway-free bank QR (below) need
no account here. The rest of this page is about the providers the code actually implements.

## What works today

The adapter column is the key in `adapters/registry.ts`; a catalog row can only take payments
when it names one. Country lists are the catalog's, and only the selected country's rows are
shown (at most five, integrated ones first).

| Provider | Countries in the catalog | Integration | Adapter | Status |
|---|---|---|---|---|
| Stripe | US, GB, ES, GR | Hosted Checkout Session, refunds | `stripe` | Implemented, **not run against a live account**. Signature, amount and settlement logic unit-tested. **The POS does not currently show its payment-link panel** — see *Known gap* below |
| Cashfree Payments | IN | Hosted Payment Link | `cashfree` | Implemented, not run live. Needs the payer phone for every link. The webhook body shape comes from Cashfree's docs (which differ across API versions) and was not exercised live; confirmation never depends on it, because the server always re-reads the link from Cashfree and the return page triggers that re-read too |
| Stripe Terminal | US, GB, ES, GR | Card-present sale on a Stripe reader, refunds | `stripe-terminal` | Implemented, not run live. Needs a physical reader connected from the POS browser; reader availability per country must be checked in the Stripe dashboard |
| Viva.com Terminal | GR | App-to-app: a deep link opens the Viva Terminal app on the same Android device | `viva` | Implemented and exercised against the Viva.com demo environment. No webhook: the result comes back through the POS device callback and is verified server-side |
| Viva.com Cloud Terminal | GR | Server-side sale to a registered terminal, result by session polling | `viva-cloud-terminal` | Implemented and exercised against the demo environment. No browser handoff, so it also works from a desktop till. Needs the *POS APIs Credentials*, not the *Smart Checkout Credentials* (those are rejected with HTTP 401), and a terminal signed in to the Viva Terminal app |
| PAYONE Terminal (TIM / Worldline) | DE, AT | Server-side sale to a cloud-connected terminal via the Worldline TIM Terminal API v2 (Nexo 5.1), result from the transaction-status endpoint | `payone-tim-terminal` | **Adapter implemented, end-to-end NOT validated** — no PAYONE partner/sandbox access, so neither the GCS-v1HMAC signing nor a real terminal sale has been exercised. Protocol shapes come from the published TIM v2 OpenAPI specification; the transaction id is derived deterministically from the payment reference, so a retry cannot double-charge. No webhook: the nexoResponse signature is undocumented, so the outcome is proven server-to-server by `GET /transactions/{id}/status`. Interface model, status mapping and the open-point register are documented in the adapter header comment and in the published TIM v2 OpenAPI specification; the operator copy is `audit9001/08-technische-integration-payone-tim.odt` (QMS-08, local audit set — untracked by design, see `.gitignore`) |
| Adyen (IRIS Payment Link) | GR | Checkout payment link restricted to IRIS | `adyen` | Implemented, not run live. IRIS only (`allowedPaymentMethods=["iris"]`); a CARD-rail intent is rejected. Go-live needs IRIS enabled in the Adyen Customer Area (DIAS code + merchant account + stores) |
| PayU, CCAvenue, BillDesk, PhonePe, PayPal / Braintree, PayPal, Square, Worldpay, Checkout.com, Redsys, PAYCOMET | listed | none | — | **Listed for reference only. EstiasiPOS cannot take payments through them yet** and refuses to store credentials for them. PhonePe ships switched off |

"Implemented" is not "supported": before relying on a gateway in production, run one Test
payment end to end with your own sandbox account (see *Trying it*).

### Known gap: Stripe's payment-link panel

`stripe.adapter.ts` does not set `hostedCheckout: true`. `activeSummary` therefore reports
`hostedCheckout: false`, and `<OnlinePayment>` — which only renders when that flag is set —
stays hidden in the POS. The consequence: with Stripe as the active gateway a cashier cannot
create a Checkout Session from the till, even though the adapter supports it. Cashfree and
Adyen set the flag and do render. This is a code fix (one line), not a documentation choice;
until it lands, do not describe Stripe as a working till flow.

**Refunds:** only Stripe, Stripe Terminal and PAYONE (TIM) can be refunded from EstiasiPOS (see
below). PAYONE refunds are *referenced* refunds — the adapter sends a Nexo `Refund` pointing at the
original transaction record, so an unreferenced refund (card physically presented without the
original slip) is deliberately not offered. Cashfree refunds are made in the Cashfree dashboard and
recorded here as an *Other* refund; Viva refunds are started in the Viva app; an Adyen IRIS payment
is refunded in the Adyen Customer Area. Test payments cannot be refunded (no money moved).

## The gateway-free bank QR

This is the one payment route that needs no provider, no contract and no credentials: the
restaurant's IBAN becomes an **EPC069-12** ("QR-Code zur Überweisung") code carrying the exact
amount due and an RF creditor reference, which every Greek banking app can scan to start an
instant transfer (DIAS/IRIS where the payer's bank offers it).

* Builder, shared by browser and server: `apps/web/lib/eps-qr.ts` and
  `apps/backend/src/modules/orders/bank-qr.ts`.
* Configured with **Bank IBAN** and **Account holder** under Settings → Restaurant.
* Shown at the till under the **Bank** method, mirrored to the customer display, and printed
  on an unpaid bill.
* It books as a plain bank transfer with the RF reference, **not** as IRIS: no provider
  confirms it, so the cashier's *Complete payment* is what records the money.

Details of the QR payload, including the structured/unstructured remittance lines and the
optional BIC, are in the header comment of either file.

## Setup flow

1. **Choose your business country.** Only that country's gateways are shown (up to five).
   This filters the list; it does not decide where you may open an account. Availability,
   merchant approval, payment methods and settlement depend on the provider's current
   rules and your merchant account.
2. **Choose a gateway** (or add a *Custom provider*: a reference entry, or a pointer at one
   of the integrations above for a country not in the catalog).
3. **Enter credentials** — only the fields that provider needs. *Test* and *Live* credentials
   are stored separately. Secrets are write-only: after saving they show as "Saved" and can only be
   replaced or deleted. Keys of the wrong mode are rejected, e.g. a `sk_live_…` key in the Test
   slot (Stripe checks the `sk_`/`rk_` prefix and the `_test_`/`_live_` segment).
4. **Add the webhook** in the provider's dashboard using the URL shown for that mode. Test and
   Live have different URLs.
5. **Test connection**, then switch **Accept online payments** on. One gateway collects at a time.
6. Mode starts as **Test**. Going **Live** needs complete Live credentials, a passing credential
   check and typing `ENABLE LIVE PAYMENTS`.

## What Test mode means

A Test payment proves the wiring (link created, provider reached, webhook verified, status read
back). It moved **no real money**, so it does **not** mark the bill as paid. The UI says so.

## How a payment is confirmed

1. The cashier taps *Create payment link*. The **server** computes the balance from the bill
   (the client never sends an amount), converts it to integer minor units and creates the
   provider's hosted page. An open link for the same bill is reused, not duplicated.
2. The customer pays. The provider sends a webhook and redirects the customer to `/pay/return`.
3. **Neither is trusted for the outcome.** The webhook is verified (provider's documented
   signature scheme over the raw body, with a replay window where the provider supports one);
   it only names the payment. The server then asks the provider for the payment's real state with
   the merchant's secret key. Only if the provider says *paid*, in the *same currency*, for *exactly the amount
   requested*, is the bill settled.
4. Settlement is idempotent: an atomic claim plus the checkout `requestId` mean retries, duplicate
   webhooks and out-of-order events cannot double-pay. Duplicate event ids are recorded and ignored.
5. If money arrived but the bill cannot take it (edited, cancelled, already paid) or the provider
   reports a different amount, the payment is flagged **Needs review** in Settings → Payments;
   it is never silently dropped or applied.

## Refunds through the gateway

Orders → Refund. If the order was paid by an online payment, the dialog defaults to **Send it back to the
customer's original payment** (switch it off to refund by cash/UPI/store credit as before). The server:

1. checks the order and the payment can both still take that amount (cap = what the payment has not already
   refunded or reserved; cap = what the order still allows);
2. **reserves** the amount, then calls the provider **once**, with an idempotency key derived from
   the refund reference so a retry returns the same refund instead of a second one;
3. records the local refund (reports, stock return, and the myDATA or VERI*FACTU entry) **only
   after the provider accepts it**.

Ambiguous outcomes are never guessed: a timeout, or the provider refunding but the local record failing, is
shown under **Settings → Payments → Refunds needing review** with what to check. Do not refund again until you
have looked in the provider dashboard. Needs the `refunds.process` permission.

## Secrets

* Stored in the database encrypted with AES-256-GCM, bound to restaurant + provider + mode.
* The key comes from **outside** the database: `INTEGRATION_SECRET_KEY`, or a mounted file named by
  `INTEGRATION_SECRET_KEY_FILE`. If neither is set it is derived from `JWT_SECRET` (set a dedicated
  key before storing live credentials, so rotating the JWT secret never strands them).
* Never returned by any API, never logged, never in audit rows, never sent to the browser or the
  Android app (the app is a thin client of your server; keys exist only on the server).
* `PUBLIC_BASE_URL` (or the first `CORS_ORIGIN`) is used for return and webhook URLs. A
  browser-supplied origin is honoured only if it is in `CORS_ORIGIN`.

### Docker
```yaml
# .env
INTEGRATION_SECRET_KEY=<long random string>      # or
INTEGRATION_SECRET_KEY_FILE=/run/secrets/integration_key
PUBLIC_BASE_URL=https://pos.example.com
```
Mount the secret file into the `backend` service (compose `secrets:` or a bind mount).

### Linux / Windows (.deb, MSIX, installer)
Set the same variables in the backend's environment file (Linux: the systemd `EnvironmentFile`;
Windows: machine environment variables or the service's environment) and restart the backend.
Webhooks need a URL reachable from the internet (Cloudflare Tunnel works).

### Android
The Android app uses your server's settings screens; there is nothing to configure in the app and
no payment secret is ever present on the device. Payment links open in the browser or are scanned
as a QR code.

## Maintaining the catalog

Built-in rows live in `apps/backend/src/payment-gateways/catalog-data.ts` (with the research date
and sources) and are refreshed into the `payment_gateway_catalog` table at start-up. A restaurant admin can add
its own entries (Custom provider). To add a gateway's *behaviour*, write an adapter implementing
`PaymentGatewayAdapter` (`adapters/adapter.ts`), register it in `adapters/registry.ts`, and name it in the
catalog. No other payment code changes.

### Research record (2026-11-05)
Selection criteria: hosted checkout/payment-link API usable without handling card data; established
acquirer or aggregator serving merchants in that country per its own docs or regulator; documented
developer API. The order is not a ranking.

The record is old and only partly describes what the code does today, so read the table above as
the source of truth. As written, `catalog-data.ts` says vendor docs were read for Stripe and
Cashfree, and that the adapter-less rows were only checked for country availability. The Viva.com
and Adyen rows were added later with their own sources (`developer.viva.com`, `docs.adyen.com`),
and `RESEARCHED_AT` still reads `2026-11-05`, so the date does not cover them. Stripe is not
listed for India because its availability there was limited/invite-only in the sources checked.
PhonePe is in the catalog but off by default. Square, Adyen, Worldpay and Checkout.com country
availability was not re-verified. Razorpay is gone: its row and adapter were removed in
`af02bd5`. Sources are stored on each catalog row and shown in the API.

## Trying it

Use each provider's own sandbox:

| Provider | Sandbox / test setup |
|---|---|
| Stripe, Stripe Terminal | Stripe test keys; Terminal simulates a reader in Test mode |
| Cashfree | Cashfree sandbox keys (a payer phone number is required) |
| Viva.com (both paths) | `demo.vivapayments.com`, POS APIs Credentials, second factor `111111`; IRIS is simulated by a 7.34 EUR sale |
| Adyen | Adyen test API key and merchant account; IRIS itself still has to be enabled for live |
| PAYONE (TIM) | No sandbox exercised yet: no partner access exists. When one is available, enter the UMID and UTID in Settings → Payments and press *Test* — it lists the terminals connected to the cloud, which separates "wrong credentials" from "no terminal connected". Until then treat this connection as unproven |

For the hosted providers, create a bill at the POS, press *Create payment link* in the checkout
panel, pay with the provider's test instrument, and watch Settings → Payments → Recent online
payments show *Paid* with "Test (no real money)". For a terminal, start the sale from the same
panel and complete it on the terminal or the simulated reader. The gateway-free bank QR needs no
sandbox: set an IBAN and scan the code with a real banking app.

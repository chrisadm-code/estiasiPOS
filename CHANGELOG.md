# Changelog

## Fork changes

This repository is a modified fork of
[Nodedr OrderRestro](https://github.com/Raktim94/nodedr-restaurant-pos).
AGPL-3.0 §5(a) requires a modified version to carry prominent notices that
files were changed, with the date of each change. That is what this file is.

Upstream history is preserved unchanged in `git log`; the entries below are
the fork's own commits, from the fork point onwards. Every commit in the range
is listed except the eight pull-request merge commits (`b4739b9`, `0eccd25`,
`309d11b`, `dbdff8e`, `ca4e75b`, `878f9e0`, `292df18`, `8d4a323`), whose content
is described under the commits they merge.

**Fork point:** `a33b8a8` — "Merge pull request #68 from Raktim94/release/1.42.0",
2026-11-22. Everything after it is this fork's work: **202 commits** touching
**909 files** (+44 042 / −6 843 lines), 2026-11-22 through 2026-12-25.

Upstream also keeps release notes, but only per version and only in
`docs/CHANGELOG-1.<minor>.<patch>.md`. Those files describe the upstream
*product*; they are not a record of what this fork changed. Most of them are
carried over untouched (see *Unchanged from upstream* below). The two records
answer different questions: `docs/CHANGELOG-*` says what a 1.x version of the
product contains, this file says which files the fork modified and when.

---

### 2026-11-22

**Greek myDATA / fiskaltrust-portal compatibility (initial commit)**

- `a18447f` — `apps/backend/src/modules/mydata/` — new module (`mydata.module.ts`,
  `mydata.service.ts`, `mydata.controller.ts`, `README.md`,
  `prisma-schema-fragment.prisma`). Signs receipts through the fiskaltrust
  Cloud SaaS for Greece and submits them to the AADE myDATA queue.
- `apps/backend/prisma/schema.prisma` — `MyDataReceipt` model.
- `apps/backend/src/app.module.ts` — module registration.
- `1df01c7` — add `BranchAccessService` to the myDATA module providers; the
  module crashed at boot on a missing DI provider.

### 2026-11-23

- `22829fa` — demo route renamed `demo` → `demo-info`.

### 2026-11-24

- `2059bfb` — myDATA wired into the checkout and refund transactions and into
  receipt printing: `apps/backend/src/modules/orders/orders.service.ts`,
  `apps/backend/src/modules/orders/escpos-receipt.ts`, auth timing fix in
  `apps/backend/src/auth/auth.service.ts` (+ `auth.timing.spec.ts`). The
  temporary `modules/mydata/escpos-receipt-patch.ts` (126 lines) is removed
  again; printing goes through the orders module instead.

### 2026-11-25

**fiskaltrust v2 request shape (nine fixes, all probe-driven)**

- `4049adb` — accept cuid2 order IDs in receipt/cancel validation; the
  UUID-only regex returned 400 on every real order.
- `57f8458` — correct URI, `POST {base}/v2/sign`.
- `82d0d41` — send the cashbox GUID in `ftCashBoxID`/`ftQueueID`; v2
  deserialises them as `Guid`, and the VAT string broke it.
- `83f87a7` — send Int64 case values as unquoted JSON numbers; v2 rejects
  quoted strings.
- `63202ca` — non-empty `Description` on charge/pay items (v2 validation).
- `3551ed8`, `2be49a4` — harden signature error mapping against undefined
  `ftSignature` entries; dump raw `ftSignatures`/`ftState` when MARK is missing.
- `3e73a46`, `9ed36e2` — send `ftPosSystemId` on `PosReceipt` requests.

### 2026-11-26

**Greek receipt data and the refund path**

- `63611a2` — v2 field names and correct GR case values.
- `d732935`, `9c51dd1` — transmit discounts, each directly after its own
  position; repair queued case values.
- `a18336c` — read signature `Data`/`Caption`, keep `ftState` exact.
- `0641c85`, `053356c`, `c75b32a` — let the middleware resolve the VAT rate
  code; send a real rate instead of `Unknown`; guard against non-Greek VAT
  rates in article data.
- `6f4f6e2` — seed uses Greek VAT rates and EUR instead of Indian GST/INR.
- `aaca621` — surface `ftStateData` when no MARK is returned.
- `efaef1f`, `b7df6a8`, `39c200a` — fiscalise refunds of paid sales as
  `IsReturn`/`IsRefund`, cover the path with tests, and never print or void a
  refund in place of the sale.

### 2026-11-28

- `ffa2797` — **Greek (el) as a complete UI language:
  `apps/web/lib/i18n/dictionaries/el.json`, `apps/web/lib/i18n/locales.ts`,
  `apps/web/lib/i18n/context.tsx`, `apps/web/components/layout/locale-sync.tsx`.
  `LOCALES` is now `en, es, fr, el`; `el.json` holds 4516 keys.**

### 2026-11-29

**Greek translation phases and the type-complete CI build**

- `ff45cdd` — refund of a single item from a receipt resolved.
- `25ba16f`, `46b96cf`, `b1bef1c` — translate daily operations, inventory and
  the remaining UI to Greek (phases 1–3); `apps/web/lib/i18n/GLOSSARY-EL.md`.
- `6d86bb3`, `dcc7c32`, `1100125` — repair what the type-complete build and the
  dictionaries surfaced: restore the English dictionary behind every `t()` key,
  add the `menu.choose` group-mode keys missing from both.

### 2026-12-04

- `595ac96` — **cash movements (no sale)** for GRC/myDATA: float top-ups, cash
  to safe/bank, owner withdrawals, recorded with a signed total.
- `7097ea1` — the `cash_movements` migration must reference the mapped table
  names (`branches`, `users`), not the Prisma model names; caught by a P3009 on
  a real deploy.
- `595ac96` also adds `docs/CHANGELOG-1.43.0.md` — a fork-authored draft note.

### 2026-12-05

**Closing receipts, migrations, audit deps, and the rename**

- `2d9a874` — cash-movement specs: signed closing total, closed-day guard,
  same-transaction fiscalisation as payment transfer (`0x0002`/`00A8`),
  offline idempotency.
- `425f5c8` — Accounting **Cash movements** tab (record and list no-sale drawer
  movements, IN/OUT picker, closed-day error surfaced); i18n en/el/es/fr.
- `c2dc48e` — close `pnpm audit` blockers: `cross-spawn ^7.1.1`,
  `engine.io ^6.6.13`, `ws ^8.23.0`, `node-forge ^1.4.4`,
  `minimatch ^11.0.10`.
- `0d07490` — pin backend image to `node:22-alpine3.20`; a newer alpine tag
  dropped `postgresql16-client`, breaking `pg_dump` in the Backup module.
- `aeefb76`, `2c2753c`, `68c3248` — fix the myDATA migration chain:
  `20261124500000_mydata_receipt_base_table` creates the `MyDataReceipt` base
  table that a later ALTER assumed, and the chain is made idempotent so a fresh
  `migrate deploy` in CI stops failing with 42P01.
- `134f58d` — printable internal **waste slip** (thermal note for discarded
  stock, explicitly not a fiscal receipt): `POST /inventory/waste/entries/print`,
  ESC/POS for the phone, el/en i18n.
- `68c3248` — **monthly + yearly closing** with lock, frozen snapshot and
  fiscal closing receipts; also adds `docs/CHANGELOG-1.44.0.md` (fork draft).
- `4ce70ed` — drop unused `AccountingModule` import from `OrdersModule`.
- `66833b2` — **rename fork to EstiasiPOS (based on Nodedr OrderRestro)**:
  user-visible strings, brand assets, workflows, packaging, mobile app id
  (`com.estiasipos.app` / `com.estiasipos.estiasipos`), image names
  `ghcr.io/chrisadm-code/estiasipos-{backend,web,updater}`.

### 2026-12-06

**CI on Node 24, Stripe Terminal, and six fiscal blockers**

- `7269aab`, `21bce33`, `a8e4f99`, `11da919`, `9dec999`, `e9fc92e`,
  `bdd1216`, `544752f`, `a485316`, `3c02ec4` — CI repair round: Node 24
  support in the workflows, four real failures behind the red runs (none were
  action versions), wait for the pinned image tag instead of racing publish,
  deb dev builds resolve a real tag, `setup-node` auto-cache disabled where
  pnpm is absent.
- `a5919cd` — **Stripe Terminal card-present adapter** with POS reader flow:
  `apps/backend/src/payment-gateways/adapters/stripe-terminal.adapter.ts`.
- `bb888db` — serialise concurrent checkouts and stop hardcoding INR.
- `662448e` — **six fiscal blocker defects** in receipts, refunds and closings
  (`mydata.service.ts` +227/−33, new spec cases, migration).

### 2026-12-07

- `2872d24`, `b370b2f` — lint fixes on the Stripe Terminal work of the day
  before: spec type-safety and no ref access during render in
  `terminal-payment`.

### 2026-12-09

**Self-references, brand, myDATA settings tab, Greek VAT helper**

- `4b435fd` — point all self-references at `chrisadm-code/estiasipos`.
- `15b9b6c` — override `unzipper ^0.12.4` (GHSA-2756-j7rr-9464, high).
- `a92606f` — replace brand assets with EstiasiPOS logos
  (`apps/web/public/logo*.png`, icons, `manifest.json`,
  `docs/assets/estiasipos-{hero,install}.svg`), add maintainer contact.
- `4eff727` — list Stripe and Stripe Terminal for Greece in the catalog.
- `d5df10f`, `8c36516` — POS print-bill tooltip wording; let print buttons
  wrap on long labels.
- `d133350` — **myDATA settings tab**: `apps/web/app/(dashboard)/settings/mydata/page.tsx`,
  `apps/web/hooks/use-mydata.ts`, `apps/backend/prisma/migrations/20261209210000_mydata_settings`.
- `01a7cd7`, `f7fdc00` — stop dropping PENDING receipts when the sandbox flag
  disagrees with the configured endpoint.
- `08c5c0d` — kiosk starts in English and offers Greek.
- `67966a7` — derive `x-operation-id` as a UUID; the sandbox rejects `ft-<cuid>`
  with HTTP 500.
- `1d96ea9` — **Greek VAT rate helper** in `packages/types/src/tax.ts`:
  `GREEK_VAT_RATES = [0, 4, 6, 9, 13, 17, 24]`, `isGreekVatRate`,
  `greekVatRateMessage`.
- `2cb6da6`, `97af22c`, `b9846be` — show card-terminal/online payment only for
  CARD; read business country from the branch, not a gateway row; attach a
  saved connection only to its own country.
- `6f6de08` — e2e menu fixtures use Greek VAT rates.

### 2026-12-12

**Node 24, bill split**

- `fa62667` — bump Node 22 → 24 in workflows, `engines` (`>=24`) and the three
  Dockerfiles.
- `784081f`, `4542ebc`, `1751b67`, `cdc952c`, `36511fc`, `e01e895` — **bill
  split** with per-group payments: split editor, box pre-fills the amount,
  a card payment charges the group's share and not the whole bill, react-hooks
  and prettier fixes.
- `48a2e0c` — hide payment-link for card-present gateways; book gateway
  payments as CARD.

### 2026-12-13

**Split arithmetic, v2 identification, OWASP pass**

- `6e9f0c5`, `2e58087`, `10e2950`, `a6e6aba`, `6a797ef`, `128ebab`,
  `24554e0`, `52f20d7` — split/payment fixes: equal share charged once, shares
  survive the first guest paying, complete button shows and charges the same
  amount, a part payment the cashier did not state is refused, one split
  formula with stored totals winning and gateway over-charge flagged.
- `8be581d`, `12eb0b1` — read the **v2 receipt identification** instead of a
  journal object that does not exist; persist the v2 queue item UUID for
  per-receipt verification (`migrations/20261213140000_mydata_receipt_identification`,
  `20261213153000_mydata_queue_item_id`).
- `9483959` — probe-verified blockers from the 2026-12 bug hunt
  (`mydata.service.ts`, `orders/settlement.ts` + `settlement.spec.ts`).
- `1b0d8b2`, `f1046d6`, `45dd968`, `47689b9`, `3791e9d` — **OWASP bug-hunt
  pass**: tenant/credential/SoD hardening, LOW findings closed, validated
  update payloads, batch cost gated as a manager figure, sync never carries
  credential material and the sync server URL is SSRF-guarded.

### 2026-12-17

**BSI IT-Grundschutz bug hunt**

- `db4e5b5` — `docs/BSI-BUGHUNT-2026-12-17.md` (consolidated findings).
- `d91951c` — close HIGH findings (fiscal, public, inventory, accounting).
- `3ef7d98` — close MEDIUM findings (sync, orders, menu, hr, backup, notifications).
- `d27b0c4` — patch semver ReDoS (GHSA-rfgr-cjwv-66j6) via `pnpm` overrides.

### 2026-12-18

**IRIS payments, Greek screenshots and PDFs, invoice parser**

- `741c5d4` — myDATA reports **IRIS** payments as their own payment type
  (`PAY_IRIS = COUNTRY_GR | 0x0000_2000_0000_000A`, type 8).
- `7d72a2b` — carry terminal signature data into `ftPayItemCaseData`.
- `98744ef` — merge PR #1 (IRIS + terminal signature data).
- `666e918`, `3f63159` — retake all 56/75 doc screenshots in Greek with EUR.
- `a718305` — read Greek supplier invoices in the invoice-text parser.
- `5939801`, `50e8d26` — rebuild the manual and tutorial as English and Greek
  PDFs (`docs/new-brand/*.pdf`), record the build pitfalls.
- `9bec95e` — memory note that the screenshot and parser commits are pushed.

### 2026-12-19

**BSI bug hunt 2026-12-19 — the largest round (29 commits)**

- `82d5637` — `docs/BSI-BUGHUNT-2026-12-19.md`.
- `f06baa9` — carry the stored terminal signature into `ftPayItemCaseData`.
- `b3d1d52`, `148d463`, `96fa1b0`, `f8c2e53`, `db96f60`, `19f2975`,
  `168796c`, `04d1bed`, `f2516fa`, `9d514bf`, `a77ee3a` — close high and
  medium findings: security, order concurrency/fiscal, inventory/mydata,
  accounting/system, hr/gift-cards (salary reads gated, gift-card face value
  capped), settings/reports/dashboard/ledger, orders/backup/compose,
  accounting/ai/mcp, standalone/tables/verifactu, audit/imports; bulk/export
  endpoints throttled and capped.
- `0192c39` — route IRIS through the confirmed gateway flows.
- `b433c22` — freeze the issuer tax id once VERI*FACTU invoices exist.
- `c3ea11b`, `9f1a75b` — block self-rejection of own waste entries and
  self-voiding of posted stock journal entries.
- `a34fa02`, `a9f3d77` — VeriFactu: align the certificate assertion; find the
  original invoice across environments on refund.
- `f6f29a6` — refuse peer sync on multi-tenant installs.
- `c78dfca`, `61b61c4` — stop tracking runtime uploads; install sample adverts
  into `UPLOADS_DIR` before seeding.
- `fb8a8f0`, `ce42304` — **QMS**: `docs/QMS-DOKUMENTENLENKUNG.md`,
  `docs/register/qms-dokumente.csv`, `docs/register/qms-kompetenz.csv`,
  `scripts/dev/docctl.mjs` and its CI job (`ci.yml`, `docctl.mjs check`);
  M-05 Kompetenzregister (ISO 9001 7.2).
- `dd39f7f`, `f3be4d0`, `f05ca46`, `d5f7a6a`, `be3d3be` — e2e fixtures for the
  four-eyes guards, CI repair, medium-round status per finding.

### 2026-12-20

**EU compliance replaces India, ISO 9001 release gate, Viva.com (37 commits)**

- `f48c2ff`, `b206e3e`, `07f2cef`, `66b48dd` — replace the India compliance
  notes with `COMPLIANCE-EU.md` (QMS-21, EU/DSGVO + GR/ES fiscal); the India
  track is removed entirely, the EU document stands alone.
- `bac2a89`, `cd0a12c`, `b206e3e`, `0d3d21a`, `bcc4315` — **ISO 9001 8.6
  release gate** (`scripts/dev/release-gate.mjs`): publish jobs bound to green
  CI, check-runs API filtered by job name, cancelled run is not a failure,
  Authorization header literal `Bearer ***` fixed.
- `9cf08d5`, `28da155`, `626bc1c`, `673b3dc` — **Viva.com Terminal adapter
  skeleton**: catalog, OAuth test, app-to-app helpers
  (`payment-gateways/adapters/viva.adapter.ts` + spec).
- `b81aea1`, `c007318` — Viva token/webhook hosts and webhook URL verification.
- `1373f0c`, `246a1cf`, `895fa01`, `a03f0ca`, `fb01a70`, `4669ac3`,
  `65d6ea1`, `fd89c38`, `930cf30`, `68ec0eb` — **Viva app-to-app sale flow**:
  deep link `createPayment`, server-side result verification, POS panel, https
  result callback, no endless 404 polling before the callback, documented sale
  parameters, open the deep link inside the tap gesture, QR fallback for
  desktop POS, ISV endpoint on 403.
- `fcde3e9`, `827d33a` — **AADE fiscal fields from the Viva terminal callback
  flow into the myDATA chain** (`migrations/20261220191500_gateway_payment_aade`).
- `af02bd5` — **remove the Razorpay adapter**.
- `595ab99`, `df2259e` — Dependabot auto-merge triggered on `pull_request`,
  not `pull_request_target`.
- `b02edfc`, `cefedd5` — close the four top findings of the 2026-12-20 BSI
  pass; `SECURITY-AUDIT-BSI-2026-12-20.md`; country gate
  (`mydata-country-gate.spec.ts`): a branch outside GR must never create a
  fiscal record and `saveSettings` refuses to enable it.

### 2026-12-21

- `aa7cc9f` — let payroll managers read slips again on payslip self-check.
- `7205e0d` — live-install workflow fetches the installer from raw GitHub and
  skips without a release.
- `1a22c0c`, `1be9c92`, `f0c84b1` — README rewritten for this fork: real
  installer URL and EstiasiPOS hero/install graphics; install and support URLs
  repointed from upstream to `chrisadm-code`.

### 2026-12-25

**README: Greek myDATA and module scope replace the upstream India copy**

- `README.md` — the last India-facing copy is gone: the intro now leads with
  AADE myDATA receipts, IRIS/SEPA bank QR and card terminals; the feature table
  (modules 1, 19, 20) lists the real tax regimes (Greek VAT with myDATA-valid
  rates, EU VAT, Spain IVA, US Sales Tax), the myDATA connection fields, the
  bank QR, Viva.com/Adyen IRIS and bill split instead of the pending note;
  "Why EstiasiPOS" trades "UPI-first checkout (India)"/"India-ready" for
  fiscal receipts, gateway-free IRIS/bank QR, offline fiscal queueing and the
  complete Greek UI. New section *Fiscalization and Greek-specific modules*
  documents myDATA, the VAT-rate discipline, myDATA payment type 8, the two
  Viva paths, Adyen IRIS links, EPC069-12 bank QR, closings and cash
  movements, with pointers to `apps/backend/src/modules/mydata/README.md` and
  `COMPLIANCE-EU.md`. The FAQ answers the Greece receipt question, keeps
  UPI/GST as a still-present-but-not-maintained path, and drops the Razorpay
  claim (adapter removed in `af02bd5`). The language switcher is documented as
  en/es/fr/**el**. Keywords and the document table follow.

**Release versioning aligned at 2.0.0, and the Windows installer fixed**

- `c76bac6` — every artifact now carries one version. `package.json` and its
  lockfile, `apps/web`, `apps/backend`, `packages/types` and `mobile` were the
  upstream 0.1.0/0.0.1/1.42.0 values; they say 2.0.0. Android `versionCode
  200000`/`versionName 2.0.0`, iOS `MARKETING_VERSION` (was 1.19.2),
  `windows/msix/AppxManifest.xml` `2.0.16.0`, and the CasaOS manifest pins
  `estiasipos-{backend,web}:2.0.0` with matching `x-casaos.version`,
  `update_at` and release notes. The fork's first tag is `v2.0.0`; upstream is
  at 1.58.3, so a fork-major cannot collide with an upstream release.
- `windows/msix/Install-EstiasiPOS.ps1` — the post-install lookup used
  `Get-AppxPackage -Name '*EstiasiPOS*'`, but `-Name` matches the package
  **identity** name (`NodedrInfotech.OrderRestro`), never the display name. The
  `66833b2` rename swapped the wildcard from `*OrderRestro*` to `*EstiasiPOS*`
  while the identity stayed `NodedrOrderRestro`, so the installer reported "the
  app is not registered" after a successful `Add-AppxPackage` — the one-click
  step of `windows-msix.yml` failed on every run since 2026-12-05. The script
  now reads the identity name out of the `.msix` it is about to install and
  looks the package up by that.

### 2026-12-27

**Release 2.1.1: verified one-click updates, and a release procedure**

- `10affb9` — `updater/server.js`, `updater/Dockerfile`,
  `updater/update-signing.pub`, `updater/signature.test.mjs`,
  `updater/testdata/`, `.github/workflows/docker-publish.yml` — the sidecar no
  longer installs `repo:X.Y.Z`, a mutable tag whose content the registry alone
  decided. The CI `sign` job collects the index digest of backend, web and
  updater, writes `digests.json`, signs it with cosign v2 (detached `.sig`,
  `--tlog-upload=false`), verifies the signature against the checked-in public
  key before uploading, and attaches both files to the GitHub release. The
  sidecar fetches them, verifies with `node:crypto` against the key baked into
  the image, refuses a list whose version differs from the requested one, and
  pulls `repo@sha256:<index-digest>`. Closes retagging, a stolen GHCR token,
  tag drift and replay of an old signed list.
- Two gaps fixed in the same commit, both of which would have made the above
  ineffective or dangerous. `updater/**` was missing from the publish
  workflow's path filter, so a change to the sidecar would never have produced
  a new image — every install would have kept the old one while the fix sat in
  the tree. And the downgrade guard compared against `from`, which after the
  first digest-pinned update is a digest; `olderThan` returns false for that,
  so the guard was silently dead exactly where it matters. The running version
  is now read from the `APP_VERSION` the image bakes in.
- New refusals: `UPDATER_ALLOW_UNPINNED` blocks converting a `:dev` / `:edge` /
  `:latest` container into a release; a container already on the target reports
  `done` instead of doing a no-op replace.
- `d5d48d1` — `apps/backend/src/system/update.service.ts`, `update.service.spec.ts`,
  `apps/web/hooks/use-updates.ts`, `settings/updates/page.tsx`, i18n en+el —
  `APP_VERSION=edge` was parsed with `parseInt("edge")` -> `NaN` -> `0.0.0`, so
  every release tag looked newer and the page offered a downgrade to `v2.0.0`
  on a build that was ahead of it. Only `dev` was special-cased. Anything that
  is not `x.y.z` is now not comparable: `updateAvailable` stays false, the API
  says so (`notComparable`), and the page shows "Not a release build" instead
  of lying with "Up to date". The guard sits in `isNewer()` as well, not only
  at the call site.
- `01ee9a1`, `7f4cfc5` — `RELEASING.md` (QMS-22) and `docs/update-signing.md`
  (QMS-23), both registered in `docs/register/qms-dokumente.csv`. The release
  procedure had no written form anywhere in the tree, and "why is everything
  `:edge`?" had no answer: a version exists only because someone pushed a
  `vX.Y.Z` tag. Both documents record what the procedure does *not* cover —
  the in-app updater cannot work on k3s (it talks to `/var/run/docker.sock`,
  a k3s node runs containerd), and repo write access remains the trust anchor
  for a signed release.
- Version files aligned at 2.1.1: root/backend/web/types/mobile
  `package.json` and their lockfiles, Android `versionCode 210100` /
  `versionName 2.1.1`, iOS `MARKETING_VERSION`, MSIX `2.1.17.0`, and the CasaOS
  manifest's image pins, `version`, `update_at` and release notes.
- **`v2.1.0` was tagged by mistake and is not this release.** The tag was
  created on 2026-12-27 at 19:40 UTC on `d5d48d1` — the update-check fix, but
  before this updater work and before any version bump — and pushed, so
  `:2.1.0` and `:latest` were built from it. That image carries no signature
  check and no `digests.json` exists for the version. The tag is deliberately
  **not** moved: rewriting a version tag after its image was published is
  exactly the retagging this change exists to make detectable. `2.1.1` is the
  first signed release, which is why `UPDATE_SIGNED_FROM` defaults to `2.1.1`
  and not to `2.1.0`.
- Not in this release: the three moving-tag pins named in `RELEASING.md` §8
  (k3s namespace `pos-grc` on `:edge` with `imagePullPolicy: Always`, the
  CasaOS updater on `:edge` next to backend/web on `2.1.1`, and the repo
  compose defaulting to `:dev`) are recorded, not changed.

---

## Unchanged from upstream

- The AGPL-3.0 licence text in `LICENSE` is unchanged. Only the copyright
  header at the top names the fork: "EstiasiPOS / Copyright (C) 2026
  EstiasiPOS, a fork of Nodedr OrderRestro by Nodedr Infotech Private Limited
  and Raktim Ranjit". `NOTICE`, `COPYRIGHT`, `COMMERCIAL-LICENSE.md` and
  `TRADEMARK_POLICY.md` carry the same header change plus the fork's own URLs.
- **Ten upstream release notes are byte-identical:** `docs/CHANGELOG-1.27.0.md`
  through `1.30.0.md` and `1.32.0.md` through `1.37.0.md`.
- **Ten more differ only in the product name:** `1.31.0.md` ("Made by NodeDR"
  → "Made by EstiasiPOS" in the sidebar footer), `1.38.0.md`
  (Download/OrderRestro → Download/EstiasiPOS), and `1.39.0.md`–`1.42.0.md`
  (title line `# OrderRestro 1.x` → `# EstiasiPOS 1.x`). No product content
  was changed.
- **Two of the 22 are this fork's own drafts**, not upstream: `1.43.0.md`
  (added in `595ac96`) and `1.44.0.md` (added in `68c3248`). They describe fork
  features and are marked `(draft)`.

## Not yet done

- **`docker-compose.yml` still defaults to a moving tag.** Every version file
  is at 2.0.0 and the fork is tagged `v2.0.0`, but both services read
  `ghcr.io/chrisadm-code/estiasipos-{backend,web}:${APP_VERSION:-dev}`, so a
  deployment that does not set `APP_VERSION` pulls `:dev`. CasaOS pins `2.0.0`.
- **DSFinV-K export** (no German audit-data export yet) and the German
  `fiskaltrust-de` module are out of scope for this Greek fork — they live in
  the TellerKlar sibling repository.
- **Placeholder domain.** `NOTICE`, `packaging/deb/product.conf`, `CITATION.cff`,
  `casaos/docker-compose.yml`, `mobile/store/*.md`, `windows/msix/STORE-LISTING.md`
  and others still use `https://estiasipos.example/` — a documentation
  placeholder, not a live site.
- **Monthly and yearly closing receipts are queued only by the explicit close
  action.** `recordMonthlyClosing`/`recordYearlyClosing` (`...2012`/`...2013`)
  run inside `closeMonth`/`closeYear` in the same transaction as the lock row,
  and the day → month → year order is enforced in code. What is missing is a
  scheduled backstop: only the daily closing has one, and it is off unless
  `MYDATA_AUTO_DAILY_CLOSING=true` (`mydata.service.ts`).
- **`stripe.adapter.ts` never sets `hostedCheckout: true`.** `activeSummary`
  therefore reports `hostedCheckout: false` for Stripe, and `<OnlinePayment>`
  only renders when that flag is set — so the POS hides Stripe's payment-link
  panel while Cashfree and Adyen render theirs. A one-line fix; until it lands
  `docs/PAYMENT-GATEWAYS.md` describes it as a known gap rather than a working
  till flow.

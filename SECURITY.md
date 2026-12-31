# Security policy
<!-- qms: id=QMS-10 version=1.2 stand=2026-12-31 autor=chrisadm freigabe=chrisadm naechste-pruefung=2027-06-30 -->

## Reporting a vulnerability
Please do **not** open a public issue. Email **security@chriscybercheck.de** with a
description, affected version, and steps to reproduce, or use GitHub's private
vulnerability reporting on this repository. Do not include real customer data.
The mailbox is operated by the manufacturer named in `MAINTAINERS.md`.

You should get an acknowledgement within **5 working days**. We ask you to give us
**90 days** from that acknowledgement before publishing details. If a fix takes
longer, we tell you the new date and the reason instead of letting the deadline
pass in silence. We will credit you if you wish.

A machine-readable copy of this contact, with the expiry of the published copy,
is served at `/.well-known/security.txt`
(`apps/web/public/.well-known/security.txt`, RFC 9116).

## Supported versions — support period

**Support period: five years from the release date of each major version line**
(CRA Art. 13(8)). For a major line such as v2.x, security-relevant fixes are
published for at least five years after the first release of that line.

What that means precisely, so it can be held and checked:

- Fixes ship in the **latest release of the supported major line**. There is no
  back-porting to older major lines and no separate commitment per minor or patch
  version — an installation stays supported as long as it runs a release of a major
  line inside its five-year window and takes the updates the in-app Updater offers.
- A release that belongs to no supported major line receives no fixes. This
  applies to every line that is not the current major (today v2.x); older lines
  exist only if a later major is released, and the same rule then covers them.
- If a major line has to end early, that is announced in `CHANGELOG.md` with the
  reason and the date, not silently.

This is reviewed once a year under QMS (`docs/register/qms-dokumente.csv`, next
2027-06-30). It is deliberately not longer: the capacity behind it is one maintainer
(see `MAINTAINERS.md` and risk R-08 in `docs/register/qms-risiken.csv`), and a period
that is missed is worse than a period that is honest.

## Actively exploited vulnerabilities and severe incidents (CRA Art. 14)

Art. 14 has applied since **11 September 2026**, ahead of the rest of the Act.
The path below is this project's procedure; it is a document of intent until the
technical reporting channel exists (gap in
[`docs/CRA-READINESS.md`](./docs/CRA-READINESS.md) §4).

1. **24 h — early warning** to the ENISA Single Reporting Platform (and to a
   national CSIRT where a member state requires it): the vulnerability, whether
   it is suspected of being exploited, and any cross-border effect.
2. **72 h — notification**: severity, affected versions, indicators of
   compromise, measures taken or planned, the reporter's contact, and any
   intent to publish.
3. **14 days after a corrective measure is available — final report**: root
   cause, the fix, exploited-in-the-wild status, and what it changes in the
   technical documentation.

The same clock starts for a severe security incident, not only a product
vulnerability. A report from a user reaches this address without passing through
a public issue; if you are unsure whether something is reportable, say so in the
mail and we decide together.

## Scope
Authentication and sessions, role-based access, tenant isolation between
restaurants, payments and bill adjustments, the Integration API and webhooks,
and the Docker/CasaOS/Windows packaging. Out of scope: denial of service by
volume, social engineering, and issues requiring an already-compromised server.

## Hardening defaults
- Sign-up is closed once a restaurant exists. `ALLOW_PUBLIC_SIGNUP=true` puts several restaurants on one server. Backup,
  update and sync settings act on the whole server, so with more than one restaurant only the restaurant that set the
  server up may use them; every other restaurant is refused. Even so, treat a shared server as a hosted service you
  operate: the database is shared, and one operator can read all of it.
- The API sends helmet headers (CSP, HSTS, nosniff), restricts CORS to
  `CORS_ORIGIN`, and rate-limits (300 req/min, 5/min on login and sign-up).
- The web server adds nosniff, frame, referrer, permissions and HSTS headers.
  A Content-Security-Policy for the web pages is not set yet (needs a nonce
  middleware).
- Dependencies: `pnpm audit --prod` reports no known vulnerabilities and CI fails on a moderate or higher advisory.
- Containers: the backend, web and updater images do **not** drop privileges
  (no `USER` line in any of the three Dockerfiles). A container escape is
  therefore a host compromise; see `docs/CRA-READINESS.md` §4.

## Operator checklist (things the software cannot decide for you)

- Set `TRUST_PROXY` to the number of reverse proxies in front of the backend. Without it every guest behind a proxy
  looks like one address, so the per-source limits (table-code guessing, login, ordering) are shared by everyone.
- Change `UPDATER_TOKEN` and `POSTGRES_PASSWORD` from the defaults in the compose files before exposing anything.
  The updater runs as root with the Docker socket; it refuses to install an older release unless you set
  `UPDATER_ALLOW_DOWNGRADE=true`.
- Backups are not encrypted: they hold password hashes and the storage secret. Keep the bucket private, and set
  `VERIFACTU_KEY` (otherwise stored VERI*FACTU certificates are keyed from `JWT_SECRET`, so rotating it breaks them).
- Network printer addresses are connections the server makes from inside your network: only users who can edit
  settings can set them, and the printer test result shows whether the address answered.
- If you operate this software for other businesses (hosting, support contract), you are a manufacturer under the
  Cyber Resilience Act in your own right — the manufacturer section of `docs/CRA-READINESS.md` tells you what that
  adds to the obligations listed here.

## Past audits
See [`SECURITY-AUDIT-REPORT.md`](./SECURITY-AUDIT-REPORT.md) (August 2026), [`docs/AUDIT-2026-11.md`](./docs/AUDIT-2026-11.md) and
[`docs/SECURITY-AUDIT-SKILL-RUN-1.md`](./docs/SECURITY-AUDIT-SKILL-RUN-1.md) (November 2026) for findings and fixes.

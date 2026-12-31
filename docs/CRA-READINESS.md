# CRA readiness (EU 2024/2847) — gap analysis
<!-- qms: id=QMS-25 version=1.1 stand=2026-12-31 autor=chrisadm freigabe=chrisadm naechste-pruefung=2027-06-30 -->

Assessed 2026-12-31 against `master` (c517031). **Readiness, not conformity.** This
document records what the repository proves and what it leaves open. It is not a
CE declaration, a conformity assessment or a legal opinion, and the row states
below are claims about files in this repository, not about a shipped unit.

Deadlines: **Art. 14 (vulnerability reporting) applies since 11 September 2026.**
The main obligations (Art. 13, Annex I) apply from **11 December 2027**.

## 1. Measured starting point

| Command | Result |
|---|---|
| `git grep -iE 'cyber.?resilience\|2024/2847\|ENISA\|CSIRT'` | no match before this document |
| `git grep -nE 'sbom\|cyclonedx\|syft' .github/workflows/` | no match |
| `find . -name security.txt` | no match before 2026-12-31 (added, verified served) |
| `find . -name dependabot.yml` | no match |
| `grep -c '^USER' apps/*/Dockerfile updater/Dockerfile` | 0 in all three |
| `git log --format='%ae' -200 \| sort \| uniq -c` | 197 christinidisadm@gmail.com, 3 admin-chris@chriscybercheck.de |

## 2. Product layer (Annex I Part I)

| Requirement | State | Evidence |
|---|---|---|
| Secure-by-default configuration | met | `SECURITY.md` "Hardening defaults"; helmet, CORS allowlist, throttler |
| Confidentiality of data | met | bcrypt cost 12, httpOnly sessions, server-side RBAC and tenant isolation — `COMPLIANCE-EU.md` "GDPR core principles" |
| Integrity of stored and transmitted data | met | Signed release digests + digest pinning, `docs/update-signing.md` |
| Update mechanism with integrity check | met (mechanism), not yet active | `docs/update-signing.md` "Status: portiert, noch nicht aktiv" |
| Secure development: dependency gate | met | `ci.yml` "Dependency audit (production)" (`pnpm audit --prod --audit-level moderate`) |
| Secure development: release gated on CI | met | `docker-publish.yml` `release-gate` (ISO 9001 8.6) |
| Least privilege inside the product | **gap** | No `USER` line in `apps/web/Dockerfile`, `apps/backend/Dockerfile`, `updater/Dockerfile` — all three run as root |
| Needlessly exposed functionality | operator-dependent | single-origin web server, backend not published in `docker-compose.yml` |

The product layer is in good shape because the BSI/OWASP audits (`SECURITY-AUDIT-REPORT.md`,
`docs/AUDIT-2026-11.md`, `docs/OWASP-BUGHUNT-2026-12-30.md`) had already forced it there. What
remains is one technical item (container privilege) and it belongs in the risk register, not in a prose claim.

## 3. Support period (Art. 13(8)) — decided: five years

**Decision (2026-12-31, manufacturer): five years from the release date of each
major version line.** `SECURITY.md` "Supported versions — support period" carries
the binding wording.

What that commits this project to, precisely:

- For a major line such as v2.x, security-relevant fixes are published for **at
  least five years** after the first release of that line.
- Fixes ship in the **latest release of the supported major line**; there is no
  back-porting to older major lines and no separate commitment per minor or patch
  version. An installation is supported while it runs a release of a major line
  inside its window **and** takes the updates the in-app Updater offers.
- A release belonging to no supported major line receives no fixes. Today the only
  major line is v2.x (`git tag --sort=v:refname` → v2.0.0, v2.1.0, v2.1.1); the rule
  matters once a v3 exists. There is no v1 line in this repository, so the wording
  names no version that cannot be verified in the tag list.
- Ending a major line early is announced in `CHANGELOG.md` with reason and date.
- Reviewed once a year under QMS (next 2027-06-30); renewable, not shortened
  retroactively.

**Wording note for reviewers:** "five years for *every* release" would contradict
"no back-porting" — two different promises in one sentence. The anchor is the major
line, because that is the only unit this project can actually keep supported with one
maintainer.

Why five and not longer: it matches the realistic service life of installed POS
hardware (5–7 years) and answers the question B2B restaurants actually ask. It is
the **upper bound this project will state**, not a number chosen to look good — the
capacity behind it is one maintainer.

Measured constraints that this decision depends on:

- `git log --format='%ae' -200 | sort | uniq -c` → 197 of 200 commits one address;
  no `CODEOWNERS`. The five years are held by a single person today (R-08).
- Release cadence from tags: `v2.0.0` 2026-12-25, `v2.1.0` 2026-12-27, `v2.1.1`
  2026-12-27; 41 commits since `v2.0.0`. Release frequency is not the constraint;
  responding to advisories is.
- **The dependency intake has to work for this to be keepable:** without
  `.github/dependabot.yml` (R-04) every advisory is handled by hand, which is the
  one workload that can break a single-maintainer five-year promise. R-04 moved from
  "process polish" to a precondition of this period.

A missed stated period is worse than a shorter honest one — that reasoning is why the
number is five and not ten, and why the review date exists.

## 4. Manufacturer layer (Art. 13/14, Annex I Part II)

| Requirement | State | Evidence / gap |
|---|---|---|
| Machine-readable security contact (RFC 9116) | met, serving verified; mailbox unverified | `apps/web/public/.well-known/security.txt` (`Contact: security@chriscybercheck.de`, `Expires` 2027-12-31). The standalone server served it on 2026-12-31 with `200`, `Content-Type: text/plain; charset=UTF-8` (fixture `public/` copied like `apps/web/Dockerfile` line 47 does). MX for the domain resolves (Zoho EU); outbound 25/tcp is blocked here, so the **alias itself is not proven to receive mail** — one operator check, see §6 |
| Contact is the manufacturer, not upstream | met, with one caveat | `SECURITY.md` "Reporting a vulnerability" = `MAINTAINERS.md` contact = `security@chriscybercheck.de`. The domain appears in commit history (`admin-chris@chriscybercheck.de`), but the reporting alias does not; the previous `christinidisadm@gmail.com` was the address on 197 of the last 200 commits |
| Support period stated (Art. 13(8)) | met | `SECURITY.md` "Supported versions — support period": five years from each release date; decision recorded in §3 |
| Coordinated disclosure deadlines | met | `SECURITY.md`: 5 working days acknowledgement, 90 days before publication |
| Art. 14 reporting (24 h / 72 h / 14 d) | **process written, channel missing** | `SECURITY.md` "Actively exploited vulnerabilities"; no ENISA Single Reporting Platform access, no named CSIRT |
| Software bill of materials | **gap** | No SBOM step in any workflow; CI artefacts would expire in 90 d while Art. 13(13) wants ~10 years |
| Vulnerability intake automation | **nominal only** | `dependabot-auto-merge.yml` exists, no `.github/dependabot.yml` — no advisory ever arrives as a PR |
| Technical documentation / technical file | **gap** | QMS set exists (`docs/register/qms-dokumente.csv`, 15 documents, `docctl check` clean) but no CRA technical file |
| EU declaration of conformity, CE marking | **gap** | Not in a source repository; a manufacturer artefact |
| Named economic operator with address | **gap** | `MAINTAINERS.md` names a person and a mail address, not a legal entity with an address |

## 5. Who is the manufacturer — decide before ranking the gaps

Two different duty sets, and the repository supports both readings:

- **Open-source steward (Art. 24):** essentially source availability plus a
  reporting channel. Fits a free, self-hosted distribution.
- **Manufacturer (Art. 13/14 in full):** applies once the software is placed on the
  market in the course of a commercial activity — including support, hosting, or a
  paid edition. `COMMERCIAL-LICENSE.md` offers exactly that, and
  `SECURITY.md` tells operators that running the software for other businesses
  makes *them* manufacturers.

**This is an open decision for the owner of this repository.** The gaps above are
listed as if the manufacturer reading applies, because that is the stricter and
therefore the safe assumption for planning.

## 6. Ordered work list

0. **One operator check, no engineer needed:** send a test mail to
   `security@chriscybercheck.de` and confirm it arrives. The alias is published in
   `security.txt` and `SECURITY.md`; MX records prove the domain, not the mailbox,
   and this host cannot reach 25/tcp to test it. If it does not receive mail, the
   reporting route is dead and both files must change before the next release. R-01.
1. **Now (Art. 14 already applies):** obtain access to the ENISA Single Reporting
   Platform and name the national CSIRT(s); the procedure in `SECURITY.md` is
   unusable without a channel. Risk R-02.
2. **Before the next release:** add `.github/dependabot.yml` so the existing
   auto-merge workflow has input; add an SBOM step (syft/Trivy) to
   `docker-publish.yml` and store it as a release artefact with a retention note. R-04, R-05.
3. **Before the next release (product):** `USER node` in the three runtime stages,
   with the paths that need write access (`/app`, upload volume) named in the
   compose file. R-03.
4. **Done — support period decided (2026-12-31):** five years, in `SECURITY.md` and
   §3. Remaining follow-up: keep R-04 (dependency intake) closed, because the period
   is only holdable with automatic advisory intake. R-06.
5. **Before 2027-12-11:** technical file, conformity assessment route, EU
   declaration, economic operator. R-07.

## 7. What this document is not

No conformity declaration, no CE claim, no statement that the product is compliant.
Every row above cites a file or a measured command so a reviewer can re-measure it;
a claim without that anchor is an opinion and does not belong here.

# OWASP Bug-Hunt Pass — 2026-12-30
<!-- qms: id=QMS-24 version=1.1 stand=2026-12-31 autor=chrisadm freigabe=chrisadm naechste-pruefung=2027-06-30 -->

**Repo:** `/var/www/fork_for_myData/nodedr-restaurant-pos-grc-compatible` (EstiasiPOS-Fork, `estiasipos` 2.1.1)
**Branch/HEAD zum Prüfzeitpunkt:** `master` @ `96ef063`
**Umfang:** 1.527 getrackte Dateien, davon 579 `.ts` / 268 `.tsx` — ca. 150.500 Zeilen TypeScript (Backend `apps/backend`, Web `apps/web`, Shared Types `packages/types`)
**Art des Passes:** statischer Quellcode-Audit gegen **OWASP Top 10 (2021)** plus POS-spezifische Flächen (Mandantentrennung, Realtime, Uploads, Payment-/Fiskal-Adapter). **Kein** dynamischer Test, **keine** Schutzbedarfsfeststellung.

**Warum statisch:** der Stack lief zum Prüfzeitpunkt nicht (`docker ps` ohne `estiasipos-*`-Container, `GET http://localhost:1995/api/health` → HTTP 000). Gegen fiskalische oder Payment-Schnittstellen wurde **kein** POST/PUT gesendet.

**Verifikationsspalte:** ✔ = am Code selbst nachgelesen · ~ = plausibel, nicht bis zur letzten Ausführung verfolgt

---

## Zusammenfassung

Die Härtung der Vorpässe (`SECURITY-AUDIT-REPORT.md`, `SECURITY-AUDIT-BSI-2026-12-20.md`, BSI-BUGHUNT 12-17/12-19) ist im Code nachweisbar wirksam. Die klassischen OWASP-Kernflächen sind sauber:

| OWASP 2021 | Ergebnis |
|---|---|
| A01 Broken Access Control | überwiegend sauber — jeder `branchId` wird gegen `BranchAccessService` geprüft; zwei Ausnahmen unten (M-4) |
| A02 Cryptographic Failures | sauber — bcrypt cost 12 mit Timing-Equaliser, AES-256-GCM für Secrets, JWT auf HS256 gepinnt, `COOKIE_SECURE`-Default bewusst dokumentiert |
| A03 Injection | **sauber** — der komplette Sync-Pfad nutzt ausschließlich gebundene Parameter (`$1`, `$2`) plus `q()`-Identifier-Quoting und `jsonb_populate_record`; keine Nutzereingabe erreicht SQL-Text |
| A04 Insecure Design | 3 Befunde (M-1, M-2, M-3) |
| A05 Security Misconfiguration | 1 Befund (M-5) |
| A06 Vulnerable Components | 1 Befund (M-6): `node-forge@1.4.4` |
| A07 Auth Failures | 2 Befunde (H-1, M-2) |
| A08 Integrity Failures | 1 Befund (M-3) |
| A09 Logging/Monitoring | 1 Befund (L-1) |
| A10 SSRF | sauber — Webhooks und Sync-Client haben eigene, gut getestete Guards |
| POS-spezifisch | Realtime, QR-/Table-Session, Payment-Origin, Upload-Magic-Bytes: sauber |

**Kein Critical, kein Blocker.** 1 High, 5 Medium, 3 Low.

---

## High

### H-1 — Staff-Login und PIN-Login haben keine kontobezogene Sperre (A07)

| Ort | Befund | Verif. |
|---|---|---|
| `apps/backend/src/auth/auth.service.ts:340-361` (`pinLogin`), `:140-180` (`login`) | Beide Anmeldewege zählen Fehlversuche **nirgends**. Es gibt weder eine Spalte noch eine Tabelle für Fehlversuche: `model User` in `schema.prisma` enthält nur `pinHash` und `sessionsValidFrom`, keinen Zähler, kein `lockedUntil`. Der einzige Schutz ist `@Throttle 5/min` pro IP. Ein 4-stelliger PIN hat 10.000 Möglichkeiten — mit wechselnden Quell-IPs (Botnetz, Cloud-Egress) ist der Raum in unter einer Stunde erschöpfbar, ohne dass irgendein Zustand serverseitig mitzählt. Dasselbe gilt für Passwörter gegen ein bekanntes Konto. | ✔ |
| Kontrast im eigenen Haus | `modules/tables/table-sessions.service.ts:478-511` implementiert exakt dieses Muster für den **Gast-Code** (`failedTries`, `lockedUntil`, `LOCK_MS`) — die Mechanik existiert also bereits und fehlt nur für die wertvolleren Staff-Konten. | ✔ |

**Empfehlung:** `failedLoginCount` + `lockedUntil` am `User` (oder eine `login_attempt`-Tabelle), Sperre nach 5–10 Versuchen mit exponentiellem Backoff, unabhängig von der IP. Für den PIN zusätzlich: Sperre pro `userId`, nicht pro IP — ein geteilter Terminal-PIN wird von einem Angreifer mit bekannter `userId` (die der PIN-Endpunkt im Body entgegennimmt) gezielt angegriffen.

---

## Medium

### M-1 — Fehlt `TRUST_PROXY`, fallen **alle** Nutzer in einen einzigen Rate-Limit-Eimer → Login-DoS (A04)

| Ort | Befund | Verif. |
|---|---|---|
| `docker-compose.yml:47` (`TRUST_PROXY: "${TRUST_PROXY:-}"`), `apps/backend/src/main.ts:112-126` (setzt `trust proxy` nur bei gesetztem Wert), `@nestjs/throttler` `throttler.guard.js:145` (`normalizeIp(req.ip, …)`) | Der Throttler keyt auf `req.ip`. Ohne `trust proxy` ist `req.ip` die Peer-Adresse — im Standard-Compose ist das **der Web-Container**, nicht der Browser. `docs/website-integration.md:93-106` bestätigt: der `/api`-Proxy reicht ein `X-Forwarded-For` unverändert durch und ergänzt nichts; ohne `TRUST_PROXY` wird es ignoriert. Folge: **alle** Angestellten einer Installation teilen sich pro Route einen 5-Anfragen/Minute-Eimer. Wer fünf fehlerhafte Logins pro Minute sendet, sperrt den Login für das gesamte Restaurant aus (`429`). Das ist eine Verfügbarkeitslücke, die ein unauthentifizierter Dritter mit einem Shell-Einzeiler auslöst. | ✔ |
| Nebenwirkung | Umgekehrt ist der Schutz gegen genau den in H-1 beschriebenen Angriff damit **nutzlos**: der Angreifer bekommt nicht 5 Versuche pro Minute für sich, sondern verbraucht den gemeinsamen Eimer — er kann die Sperre also nicht „ausreizen“, aber er kann sie als Waffe benutzen. | ✔ |

**Empfehlung:** Im ausgelieferten Compose `TRUST_PROXY` auf die tatsächliche Hop-Zahl setzen (hier `1`) — der Web-Container ist der einzige Pfad zum Backend. Zusätzlich den Login-Throttle auf einen Schlüssel umstellen, der `req.ip` **und** die angegebene Login-ID kombiniert, damit ein einzelner Angreifer nie den Eimer aller anderen belegt.

### M-2 — Zukunftsdatierte `ts` im Sync-Push schattet eine Zeile dauerhaft ab (A08, A04)

| Ort | Befund | Verif. |
|---|---|---|
| `apps/backend/src/sync/sync.service.ts:172-313` (`applyChanges`/`push`), `:233-243` (`newer`-Prüfung) | Der Peer liefert pro Änderung `c.ts` selbst mit; `applyChanges` schreibt diesen Wert unverändert in `sync_changes`. Angewendet wird eine Änderung nur, wenn keine neuere Zeile existiert (`ts > $3 OR (ts = $3 AND NOT $4)`). Ein Gerät mit falsch gestellter Uhr (oder ein kompromittierter Peer) schreibt damit einen Zeitstempel weit in der Zukunft. Jede spätere lokale Änderung an derselben Zeile ist danach „älter“ und wird stillschweigend verworfen (`result.skipped`) — ohne Fehler, ohne Konfliktmeldung. Die Zeile bleibt für immer auf dem eingefrorenen Stand, auf allen Geräten. Kein Angreifer nötig: eine CMOS-Batterie reicht. | ✔ |
| Zusatz | `push` (Z. 312) prüft die Form von `changes` nicht weiter; `applyOne` fängt unbekannte Tabellen über `meta.get(c.tbl)` ab und wirft dann — das ist korrekt, aber die Zeitstempel-Plausibilität fehlt an derselben Stelle. | ✔ |

**Empfehlung:** `c.ts` auf ein Fenster um `now()` klemmen (z. B. ±5 min, sonst als Konflikt ablehnen statt anwenden) — dieselbe Skew-Logik, die der Aggregator-Webhook in `aggregator-orders.service.ts:126-143` schon hat.

### M-3 — Sync-Peer kann `roles`/`users` schreiben: Rechteausweitung jenseits der Credential-Scrubber (A08)

| Ort | Befund | Verif. |
|---|---|---|
| `apps/backend/prisma/migrations/20261213230000_sync_credential_tables/migration.sql:16-27` (`sync_is_synced_table`), `:34-45` (`sync_scrub`) | Ausgeschlossen sind nur `backups`, `verifactu_*`, `mydata_settings`, die Key-/Session-Tabellen und die Gateway-Credentials. **Nicht** ausgeschlossen (Tabellennamen laut `@@map` in `schema.prisma`): `roles` (`:328`), `role_permissions` (`:338`), `user_permission_overrides` (`:311`), `users` (`:416`), `restaurants` (`:131`), `branches` (`:252`), `audit_logs` (`:503`). `sync_scrub` entfernt aus `users` nur `passwordHash`, `pinHash`, `twoFactorSecret`, `twoFactorRecoveryHashes` — **nicht** `roleId` und nicht `isActive`. Ein Inhaber des `SYNC_API_KEY` kann also eine `roles`-Zeile mit beliebigen `role_permissions` anlegen und einem bestehenden `users`-Datensatz diese `roleId` zuweisen. Die Anmeldung bleibt gesperrt (Hash wird auf `"!"` gesetzt), aber ein anschließend per PIN angemeldetes oder per Sync übernommenes Konto trägt die Rechte. | ✔ |
| Eingrenzung | `sync-key.guard.ts:33-49` verweigert den Dienst, sobald `ALLOW_PUBLIC_SIGNUP=true` oder mehr als ein Restaurant existiert. Der Kanal ist also auf Single-Tenant-Installationen beschränkt und der Peer ist als vertrauenswürdig entworfen. Das Risiko ist damit „kompromittierter Peer/geleakter Sync-Key = Vollzugriff auf Rechte", nicht „beliebiger Internetnutzer". | ✔ |
| Nebenbefund | `audit_logs` ist synchronisierbar. Ein Peer kann damit Prüfpfad-Einträge schreiben oder überschreiben. Für ein ISO-27001-/BSI-relevantes Log ist das ein Integritätsproblem, unabhängig von der Ausnutzbarkeit. | ~ |

**Empfehlung:** `roles`, `role_permissions` und `audit_logs` aus `sync_is_synced_table` nehmen; falls Rollen mitwandern müssen, `roleId` in `sync_scrub` für `users` ergänzen und beim Anwenden gegen die lokal vorhandenen Rollen validieren.

### M-4 — `GET /v1/settings/display` gibt Auszahlungsdaten an **jeden** Angestellten (A01)

| Ort | Befund | Verif. |
|---|---|---|
| `modules/settings/settings.controller.ts:39-49` (`@Auth()` ohne Permission) → `settings.service.ts:25-65` | Die Route ist bewusst „nur angemeldet", weil der POS-Kopf Logo und Währung braucht. Sie liefert aber zusätzlich `bankIban`, `upiVpa`, `bankPayeeName`, `upiPayeeName`, `legalName`, `gstNumber`, `maxManualDiscountPercent` und `giftCardMaxValue` mit. Jeder Kellner und jeder Rider liest damit das Bankkonto des Hauses. Inkonsistent zur eigenen Härtung: `settingsService.get()` wurde in BSI-BUGHUNT-2026-12-19 ausdrücklich auf eine Allowlist unter `settings.manage` reduziert, `getDisplay` blieb daneben stehen. | ✔ |
| Gleiches Muster | `bankIban`/`upiVpa` sind als IBAN bzw. VPA streng validiert (`packages/types/src/settings.ts:29-35`) — die *Eingabe* ist also gut geschützt, nur die *Ausgabe* nicht. | ✔ |

**Empfehlung:** `getDisplay` auf das reduzieren, was die Oberfläche tatsächlich rendert (Name, `legalName`, `logoUrl`, `currency`, `timezone`), und die Zahlungs-/Steuerfelder in `get()` belassen.

### M-5 — AI-Endpunkte ohne eigenen Throttle, mit 12-MB-Body (A05/A04)

| Ort | Befund | Verif. |
|---|---|---|
| `apps/backend/src/ai/ai.controller.ts:60-90` (`@UseGuards(JwtAuthGuard)`, **kein** `@Throttle`), `main.ts:128` (`json({limit: '12mb'})` nur für `/api/v1/ai`), `ai.controller.ts:20-40` (`chatSchema`: 50 Nachrichten × 20.000 Zeichen, Bild bis 8 MB base64) | Die Route hat nur den globalen Eimer (300/min/IP, siehe M-1: faktisch einer pro Installation) und keine Berechtigung — jeder angemeldete Mitarbeiter darf sie aufrufen. Jeder Aufruf geht an einen kostenpflichtigen Provider (`generativelanguage.googleapis.com`, `api.openai.com`) mit dem Schlüssel des Betreibers. 300 Anfragen/Minute × 12 MB sind sowohl ein Quota- als auch ein Speicher-Problem. `execute-action` daneben prüft `requiredPermission` pro MCP-Tool korrekt (`ai.service.ts:512-525`) — die *Lese*-Seite ist also gehärtet, die *Kosten*-Seite nicht. | ✔ |

**Empfehlung:** `@Throttle` auf `chat` und `execute-action` (z. B. 10/min), Tagesbudget pro Restaurant, und das 12-MB-Limit auf die Vision-Route beschränken statt auf das ganze Präfix.

### M-6 — `node-forge@1.4.4`: 13 High-Advisories, erreichbar über den Zertifikat-Upload (A06)

| Ort | Befund | Verif. |
|---|---|---|
| `pnpm-lock.yaml:4781` (`node-forge@1.4.4`), `modules/verifactu/verifactu.aeat.ts:54-55` (`forge.pkcs12.pkcs12FromAsn1`), `modules/verifactu/verifactu.controller.ts:66-92` (Upload, `settings.manage`, 256 KB) | `pnpm audit --prod` meldet **31** Schwachstellen (13 high, 10 moderate, 8 low), praktisch alle in `node-forge`. Die verbleibende Nutzung im Produktionspfad ist das Parsen einer vom Betreiber hochgeladenen `.p12`-Datei. Damit ist insbesondere „Denial of Service via unbounded PBE iteration counts in PKCS#12" erreichbar: ein `settings.manage`-Konto lädt eine Datei mit extrem hoher Iterationszahl hoch und blockiert den Node-Event-Loop des Backends — die Kasse steht. Die X.509-/TLS-Verifikations-Advisories sind **nicht** erreichbar, weil `inspectCertificate` keine Kette prüft (kein `verify`/`caStore` in `verifactu.aeat.ts`). | ✔ |
| `minimatch` | moderate, über `archiver > archiver-utils > glob` — nur im Backup-Zip-Pfad, nicht mit Nutzereingabe gefüttert. | ~ |

**Empfehlung:** `node-forge` auf `>=1.4.5` (besser `1.5.x`) heben; die PBE-Iterationsgrenze zusätzlich im Adapter selbst prüfen, weil eine Bibliotheks-Aktualisierung den DoS-Vektor nur teilweise schließt.

---

## Low

### L-1 — Kein Audit-Ereignis für Anmeldung, Fehlanmeldung oder PIN-Login (A09)

| Ort | Befund | Verif. |
|---|---|---|
| `apps/backend/src/auth/auth.module.ts:5,14` importiert `AuditModule`; `apps/backend/src/auth/auth.service.ts` enthält **null** `audit`-Aufrufe (`grep -c audit` → 0) | Erfolgreiche und fehlgeschlagene Anmeldungen, `deleteOwnAccount` und der PIN-Login hinterlassen keine Spur in `audit_logs`. Nur `two-factor.service.ts` schreibt (2FA aktivieren/deaktivieren). 21 andere Services protokollieren sauber über `AuditService`/`@AuditAction`. Für BSI APP.3.1 / ISO 27001 A.8.15 ist „wer hat sich wann und wie oft erfolglos angemeldet" eine Pflichtfrage, die dieses System derzeit nicht beantworten kann — und sie ist die direkte Gegenmaßnahme zu H-1. | ✔ |
| **Korrektur beim Umsetzen** | Der Satz oben nannte auch den **Passwortwechsel**. Das war zu weit: `users.service.ts:218-236` schreibt bei einer Passwortrotation bereits `staff.updated` mit `passwordChanged: Boolean(dto.password)` — als Flag, nicht als Wert, damit das Audit-Log nicht zur zweiten Stelle wird, an der Geheimnisse lecken. Die Lücke betraf nur die Sign-in-Pfade und die Selbstlöschung. | ✔ |

### L-2 — `sync-peer/push` ohne Body-Größenbegrenzung pro Aufruf

| Ort | Befund | Verif. |
|---|---|---|
| `main.ts:129` (`BODY_LIMIT` Default 100 kb), `sync.controller.ts:45-49` | Der Sync-Push ist auf 100 kb begrenzt, schreibt aber bis zu `PUSH_PAGE` Änderungen pro Transaktion mit 120 s Timeout. Ein Peer mit Key kann wiederholt große Batches senden und die Datenbank über die Zeit auffüllen, ohne dass eine Obergrenze pro Zeitfenster existiert (Throttle: 60/min). Nur bei aktiviertem Sync erreichbar. | ✔ |

### L-3 — `GET v1/downloads/stats` ist die einzige unauthentifizierte Route ohne Throttle

| Ort | Befund | Verif. |
|---|---|---|
| `modules/downloads/downloads.controller.ts:14-30` | `go/:channel` ist korrekt auf 20/min gedrosselt. `stats` daneben hat **keinen** `@Throttle` und ist unauthentifiziert — es fällt nur unter den globalen Eimer. Der Endpunkt liest lediglich zwei Zähler, also kein Schreibzugriff und kein Datenabfluss; er ist nur der einzige verbleibende ungeschützte Lesezugriff außerhalb der bewusst öffentlichen Gast-Routen. Reputationskosmetik, kein Sicherheitsrisiko. | ✔ |

---

## Nachgeprüft und **sauber** (kein Befund)

Damit der nächste Pass nicht dieselben Flächen erneut liest:

- **SQL-Injection:** Der gesamte `$queryRawUnsafe`-Bestand liegt in `sync/sync.service.ts` (40+ Stellen). Tabellen- und Spaltennamen kommen ausschließlich aus `tableMeta()` (DB-Katalog), werden durch `q()` mit verdoppelten Anführungszeichen gequotet (`:152-154`), alle Werte sind gebundene Parameter. Nutzereingaben erreichen nie SQL-Text. ✔
- **Realtime-Gateway:** `realtime.gateway.ts:57-97` verlangt das Session-Cookie, verifiziert das JWT, prüft `isRevoked`, und ruft `branchAccess.assertAccess` vor jedem Room-Join. Ein zusätzlicher User-Room trennt berechtigungsgesteuerte Notifications vom Branch-Broadcast. ✔
- **Webhook-Signaturen:** Aggregator (`aggregator-orders.service.ts:96-143`) — HMAC über die exakten Bytes, `timingSafeEqual`, 5-Minuten-Fenster, Idempotenz. Payment-Gateways (`gateway-payments.service.ts:841`) delegieren an `adapter.verifyWebhook` mit Signature-, Body- und Zeitfenster-Tests pro Adapter. ✔
- **SSRF:** `webhooks/net-guard.ts` blockt IPv4-Bereiche per Maske und IPv6 inklusive `::ffff:`-gemappt, NAT64, 6to4, Teredo und „nicht eindeutig lesbar → ablehnen". Für den Sync-Client zusätzlich `sync-url.ts` mit manuell verfolgten Redirects (jeder Hop wird neu geprüft). ✔
- **Uploads:** `image-upload.config.ts` prüft Magic Bytes **nach** dem Schreiben auf Platte und löscht bei Fehlschlag; `media-upload.config.ts` dito für MP4/WebM. SVG ist nicht erlaubt, der Dateiname ist eine UUID. ✔
- **Auth-Krypto:** bcrypt cost 12 mit Dummy-Hash-Timing-Equaliser für unbekannte IDs (`auth.service.ts:34-52`, `:206-216`), JWT auf `algorithms: ['HS256']` gepinnt, Sessions über `sessionsValidFrom` in Millisekundenauflösung widerrufbar, Gerätebindung über `did`. ✔
- **Secrets:** `.env` ist `0600`, nicht getrackt, in `.dockerignore`; `resolveJwtSecret` verweigert Platzhalter und persistiert ein generiertes Secret mit `0600`. Provider-Secrets liegen AES-256-GCM-verschlüsselt in der DB, der Schlüssel bewusst nicht in der DB (`INTEGRATION_SECRET_KEY_FILE`). ✔
- **Web-Härtung:** `helmet`, CORS als explizite Origin-Liste mit `credentials: true` und `'*'` herausgefiltert, `trust proxy` nur als Zahl 0–5, Swagger hinter `NODE_ENV=production` (im Dockerfile gesetzt), Security-Header in `next.config.ts`, CSP bewusst und begründet offen. ✔
- **Mandantentrennung:** Stichprobe über alle 57 Controller — jede Route mit `branchId` ruft `BranchAccessService` auf, außer den drei dokumentierten Ausnahmen (`integrations.controller.ts` prüft den Branch-Scope des API-Keys, `ai.controller.ts` prüft in `executeAction`, `gateway-payments.controller.ts` prüft über die Bestellung). Kein IDOR über bloße `id` gefunden; die Update-Pfade (`menu`, `display`, `tables`, `operations`, `delivery`) rufen jeweils `assert*InBranch`/`own()` vor dem Schreiben. ✔
- **Gast-Routen:** `requireTableSession` ist per Default `true`; `tableOrder` erzwingt den Grant zusätzlich bei Online-Zahlung oder gehaltenem Auftrag, unabhängig von der Einstellung (`public-menu.service.ts:393-402`); `getStatus` liefert ohne Grant nur `status/paid/kitchen/paged` statt der ganzen Rechnung. ✔
- **Payment-Redirects:** `baseUrl()` akzeptiert ein `origin` nur, wenn es in `CORS_ORIGIN` steht, sonst fällt es auf `PUBLIC_BASE_URL` zurück (`gateway-payments.service.ts:114-121`). ✔
- **Validierung:** 225 `ZodValidationPipe`-Einsätze gegen 174 `@Body()`-Handler; die vier Dateien ohne Pipe (`sync`, `verifactu`, `mydata`, `dashboard`) validieren im Service per `safeParse` oder `sanitizePrefs`. Zod-Schemas sind nicht `.strict()`, aber der Pipe gibt `result.data` zurück — unbekannte Schlüssel werden also **gestrippt**, nicht durchgereicht. Damit ist Mass Assignment über `data: dto` nicht ausnutzbar. ✔

---

## Fix-Status (Stand dieses Branch)

**H-1 und M-1 sind im Branch `fix/owasp-lockout-and-throttle-key` behoben** — Commit „fix(auth,throttle): lock an account after repeated failures, key the throttle per credential".

- **H-1:** `model User` hat jetzt `failedLoginCount`/`loginLockedUntil` und `failedPinCount`/`pinLockedUntil` (Migration `20261230230000_login_lockout`, rein additiv, gegen ein Wegwerf-Postgres deployt und driftfrei geprüft). Sperre nach 5 Fehlversuchen, gestaffelt 15 min → 30 min → 60 min. Gezählt wird atomar per `{ increment: 1 }`, ein Versuch auf ein bereits gesperrtes Konto verlängert die Sperre **nicht**. Passwort und PIN sind getrennte Zähler, damit ein falscher Terminal-PIN den Manager-Login nicht sperrt.
  - Beim Umbau aufgefallen und mitbehoben: ein 429 auf ein *falsches* Passwort hätte die Sperre selbst zur Existenzsonde gemacht (429 = Konto existiert, 401 = nicht). Der 429 kommt deshalb nur, wenn das **richtige** Passwort auf ein gesperrtes Konto trifft; ein falsches bleibt 401. Verglichen wird außerdem immer, auch auf gesperrten Konten — sonst antwortet ein gesperrtes Konto schneller als ein unbekanntes und verrät sich über die Zeit.
- **M-1:** Der Throttle-Schlüssel ist jetzt `IP + gehashte Login-ID` auf `login`/`register`/`pin-login` (`common/guards/throttle-tracker.ts`). Damit hat jede Anmelde-ID ihr eigenes 5/min-Budget, statt dass sich das ganze Restaurant einen Eimer teilt.
  - **Bewusst nicht** wie hier zunächst vorgeschlagen umgesetzt: `TRUST_PROXY=1` als Compose-Default. Der Web-Container reicht ein `X-Forwarded-For` unverändert durch (`docs/website-integration.md:93-106`), ein vertrauenswürdiger Hop würde also jedem LAN-Client erlauben, die vom Limiter gesehene Adresse zu wählen — Tausch einer Sperre gegen einen Bypass. Die Ursache (geteilter Eimer) ist mit dem Schlüssel behoben, ohne dem Aufrufer zu vertrauen. `TRUST_PROXY` bleibt unverändert opt-in.

**M-2, M-4, M-5 und M-6 sind im Branch `fix/owasp-mediums-sync-settings-ai-deps` behoben** — Commit „fix(sync,settings,ai,deps): close the OWASP mediums M-2/M-4/M-5/M-6".

- **M-2:** `applyChanges` weist Änderungen ab, die weiter als 5 Minuten in der Zukunft datiert sind, und meldet sie als Konflikt statt sie zu klemmen (`partitionByFutureSkew`, 6 Tests). Das Fenster ist **einseitig**: ein Gerät, das eine Woche aus war, darf weiterhin alte Änderungen nachreichen — das ist Offline-First und verliert korrekt nach Last-Writer-Wins.
  - **Nicht** auf dem Routine-Pull aktiv. Beim Selbst-Review aufgefallen: der Filter lief zuerst auf allen Pfaden, damit hätte ein Server, dessen Uhr ein paar Minuten vorgeht, jeden Pull des Clients abgelehnt — der Client hätte nichts mehr geholt und jede Zeile als Konflikt gemeldet. Die Prüfung greift jetzt nur beim Push und beim initialen Adopt/Merge, wo tatsächlich ein fremdes Log herein kommt.
  - Reihenfolge ist Teil des Fixes: der Filter läuft **vor** `compact`. Andersherum gewinnt der Zukunftseintrag den Slot pro Zeile und nimmt die legitime ältere Änderung derselben Zeile mit — die Spec prüft genau diese Gegenrichtung.
- **M-4:** `giftCardMaxValue` ist aus `GET /v1/settings/display` entfernt. Es steht nicht im Frontend-Typ `DisplayRestaurant` und wird nirgends gelesen; ein Kassierer, der die Obergrenze kennt, weiß genau, wie groß er eine Karte ausstellen darf.
  - **Korrektur an diesem Bericht:** die Empfehlung oben, die Ausgabefelder pauschal auf „was die Oberfläche rendert" zu kürzen, war zu weit. `bankIban`, `upiVpa`, `bankPayeeName` und `upiPayeeName` sind im Checkout **aktiv nötig** — der Gast-Bank-QR wird daraus gebaut (`checkout-panel.tsx:265-278`) — und stehen ohnehin auf jeder Rechnung, die der Gast bekommt. Sie bleiben drin, mit Begründung im Code. Nur das wirklich ungenutzte Feld fällt weg.
- **M-5:** `POST /v1/ai/chat` auf 20/min, `POST /v1/ai/execute-action` auf 10/min (letzteres führt bis zu 20 echte DB-Mutationen pro Aufruf aus). Vorher griff nur der globale Eimer, obwohl jeder Aufruf über den Provider-Schlüssel des Betreibers abgerechnet wird.
- **M-6:** `node-forge` 1.4.4 → 1.7.0, plus vier weitere Overrides, die der `pnpm audit --prod` der CI bemängelte (`ws`, `js-yaml`, `minimatch`, `glob`, `hono`). **Der Audit ist damit grün (0 Befunde)** — das war der zweite rote CI-Job.
  - Die Overrides waren die eigentliche Ursache: `node-forge` stand sowohl in `package.json` als auch als Override in `pnpm-workspace.yaml`, und der Override gewinnt. Ein Bump nur der Dependency ließ den Lockfile auf 1.4.4 stehen.
  - `glob` springt dabei über eine Major-Grenze (14 → 15), weil die Advisories keinen 14er-Fix haben. `archiver-utils` ruft `glob.sync()` auf; das ist in 15 unverändert vorhanden und ein echter `exceljs`-Roundtrip (schreiben + wieder lesen) läuft durch.

**M-3 ist im Branch `fix/owasp-m3-sync-authority` behoben** (Option A, entschieden 2026-12-31) — Migration `20261231140000_sync_authority_tables`.

- **Was raus ist:** `roles`, `role_permissions`, `user_permission_overrides` und `audit_logs` stehen jetzt in `sync_is_synced_table`; die bereits existierenden Trigger auf diesen vier Tabellen werden zusätzlich gedroppt (der Denylist-Eintrag allein verhindert nur neue Trigger — die alten feuern weiter) und die im Log liegenden Einträge gelöscht, sonst würde der nächste Pull genau die Schreibvorgänge nachspielen, die die Migration verhindern soll.
- **`users.roleId` ist nicht mehr peer-schreibbar** und steht in `sync_scrub`. Das war der eigentliche Eskalationspfad: Berechtigungen werden bei **jedem** Request neu aus der Rolle abgeleitet (`effectivePermissions`), ein gepushter `roleId` wirkt also sofort auf eine bereits offene Sitzung — ohne neue Anmeldung und ohne dass ein Passwort angefasst wird.
- **Konto-Übernahme bleibt funktioniert.** `roleId` ist per Install-Cuid nicht übertragbar und `NOT NULL` mit FK, ein bloßes Streichen hätte also jedes Konto beim Adopt zum Konflikt gemacht. Statt dessen reist der Rollen**name** mit (`sync_capture_row`), und beim Anwenden wird die **lokale** ID über den Namen aufgelöst (`sync_prepare_row`). Ein Name, den es lokal nicht gibt, bleibt unaufgelöst: die Zeile scheitert dann sichtbar an ihrem Fremdschlüssel, statt still in irgendeine Rolle zu rutschen.
- **Adopt-Pfad:** `TRUNCATE restaurants CASCADE` leert über den FK die Rollen mit, und die kommen künftig nicht mehr vom Peer. `ensureBaseRoles` legt fehlende **Basis**-Rollen deshalb aus dem Seed **dieses** Builds neu an — der Peer darf sagen „dieses Konto ist OWNER", er darf nicht sagen, was ein OWNER darf. Eine im Peer definierte **Custom**-Rolle wird bewusst nicht nachgebaut, weil ihr Berechtigungssatz nur dort existiert; der Operator legt sie neu an, der nächste Pull löst die Zeile dann über den Namen auf.
  - Reihenfolge ist Teil des Fixes: der Nachzug läuft **pro Retry-Pass**, nicht einmal vorab. Nach einem Adopt kommt das Restaurant erst in derselben Charge an, und eine Rolle kann vor ihrem Restaurant nicht existieren (`roles.restaurantId` ist FK) — vorab hätte die FK-Verletzung die ganze Charge abgerissen.

Verifiziert: Migration auf zwei frischen Postgres-Instanzen angewendet; die vier Tabellen melden `sync_is_synced_table` = false; `sync_install_triggers()` baut 46 Trigger neu, aber keinen auf den vieren; `sync_capture_row` strippt `roleId`+Hashes und hängt `roleName` an (auch im `sync_seed`-Pfad geprüft); `sync_prepare_row` setzt die lokale Rolle ein, lässt unbekannte Namen unaufgelöst und reicht andere Tabellen unverändert durch; kein Schema-Drift durch die Migration. Backend 945/960 Unit-Tests, e2e 437/450 (13 skipped, beide wie zuvor), Typecheck und ESLint clean.

**L-1 bis L-3 sind im Branch `fix/owasp-lows-audit-sync-throttle` behoben** — Commit „fix(auth,sync,downloads): close the OWASP lows L-1/L-2/L-3". Damit ist der Bericht vollständig abgearbeitet: H-1, M-1 bis M-6, L-1 bis L-3.

- **L-1:** `AuthService` schreibt jetzt `auth.login`, `auth.login_failed`, `auth.pin_login`, `auth.pin_login_failed`, `auth.registered` und `auth.account_deleted` (8 Tests).
  - **Fehlversuche werden nicht awaited, Erfolge schon.** Ein INSERT kostet einen Bruchteil eines bcrypt-Vergleichs mit cost 12, aber der Unterschied ist **systematisch** — über viele Requests wäre „diese Adresse existiert" wieder messbar, und genau das baut `spendDummyChecks` sorgfältig ab. Auf dem Erfolgspfad ist nichts mehr zeitkritisch, dort wird gewartet.
  - **Versuche gegen unbekannte Login-IDs schreiben nichts.** Dieser Pfad ist ohne Credentials erreichbar; eine Zeile pro Fehlversuch wäre eine Tabelle, die jeder von außen füllen kann — zumal `audit_logs` keine Retention hat. Ein Eintrag entsteht erst, wenn wirklich gegen ein Konto verglichen wurde, und ist damit durch den Login-Throttle begrenzt statt durch nichts.
  - **Ein kaputter Audit-Schreibvorgang bricht die Anmeldung nicht.** Ein Prüfpfad, der Personal aus der Kasse aussperrt, ist schlimmer als eine Lücke im Pfad; der Fehler wird laut geloggt. Beide Richtungen sind getestet.
  - **Korrektur am Befund oben:** der Passwortwechsel war bereits abgedeckt (`staff.updated` mit `passwordChanged`-Flag). Die Lücke betraf die Sign-in-Pfade und `deleteOwnAccount`.
- **L-2:** `MAX_PUSH_CHANGES` (= `PUSH_PAGE`, 200) begrenzt eine Push-Charge, geprüft im Controller (bevor der Body zu Arbeit wird) und nochmal in `push()`. 200 ist der Protokollvertrag, kein geratener Wert: der Client paginiert sein eigenes Log mit genau diesem `LIMIT`.
  - **Abgelehnt statt gekürzt.** Den Rest stillschweigend zu verwerfen würde den Sender glauben lassen, die Änderungen seien angenommen — er würde sie beim nächsten Pull überspringen. Ein Datenverlust als Limit getarnt.
- **L-3:** `GET /v1/downloads/stats` auf 60/min. Nur Hygiene — der Endpunkt liest zwei Zähler — aber ein anonymer Aufrufer soll auch dafür kein Budget von 300/min bekommen.

Verifiziert: Backend 953/968 Unit-Tests (15 skipped wie zuvor, +8 neue), e2e 437/450 gegen frisches Postgres (44 Suites, 0 Fehler), Typecheck und ESLint clean.

### M-3 — Ursprungsbefund (zur Nachvollziehbarkeit)

Der Sync-Peer konnte `roles`, `role_permissions`, `user_permission_overrides` und `audit_logs` schreiben. Entschieden am 2026-12-31: Variante A, Rollen raus aus dem Sync. Zwei Punkte aus der Analyse, die weiter gelten:
- Der Sync-Kanal ist per `sync-key.guard.ts` auf Single-Tenant beschränkt (verweigert bei mehr als einem Restaurant oder `ALLOW_PUBLIC_SIGNUP=true`). Es ging also nie um Mandant A gegen Mandant B.
- Rollen-IDs sind Cuids pro Installation. „Dieselben Rollen auf allen Kassen" hat in dieser Form **nie** funktioniert — eine frische Kasse seedet ihre eigenen Rollen, und die vom Server wären als zweite Garnitur dazugekommen.

## Empfohlene Reihenfolge

1. **H-1** — Kontosperre für `login` und `pinLogin` (Muster aus `table-sessions.service.ts` übernehmen).
2. **M-1** — `TRUST_PROXY=1` im Compose-Default; Login-Throttle-Schlüssel auf IP **+** Login-ID.
3. **M-2** — `c.ts` im Sync-Push auf Plausibilitätsfenster klemmen.
4. **M-3** — `roles`, `role_permissions`, `audit_logs` aus dem Sync-Umfang nehmen.
5. **M-6** — `node-forge` aktualisieren; Iterationsgrenze im Adapter.
6. **M-4**, **M-5**, **L-1** bis **L-3** — Allowlist, Throttle, Audit-Ereignisse.

Die Punkte H-1, L-1 und M-3 sind zusätzlich QMS-relevant (Nachweisbarkeit von Zugriffen und Änderungen) und gehören in den Maßnahmenplan `audit9001/06`.

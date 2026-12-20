# BSI IT-Grundschutz Bug-Hunt Pass — 2026-12-20

**Repo:** `/var/www/fork_for_myData/nodedr-restaurant-pos-grc-compatible` (EstiasiPOS-Fork)
**Branch zum Prüfzeitpunkt:** `fix/viva-terminal-pending-expiry` (HEAD `68ec0eb`)
**Art des Passes:** statischer Code-Audit mit Framework-Traceability — **keine** Schutzbedarfsfeststellung, kein Soll-Ist-Vergleich. 9 Collector-Teile über ~72k Zeilen Backend + ~30k Zeilen Web; jeder Collector mit eigenem Lesebudget. Alle 9 lieferten strukturierte Ergebnisse (9/9 first-try).

## Tag-Verification (dieser Lauf)

Die BSI-Kompendium-Seiten waren in diesem Lauf nicht abrufbar (403). **Kein Baustein-Titel wurde in diesem Lauf gegen die Quelle geprüft** — daher werden hier keine BSI-Baustein-Titel behauptet. Wo ein rechtlicher Anker existiert, wird er als primäre Spalte genannt (AO §146 / GoBD, DSGVO, §14 UStG); die Collector-Baustein-Zuordnungen (APP.3.1, APP.4.4, OPS.2.2, CON.8 u.a.) sind in den Collector-Rohdaten erhalten, bleiben hier aber **unverifiziert** und sind keine Compliance-Aussage.

## 1. Befunde — selbst am Code verifiziert

| # | Schwere | Fundort | Was | Verifikation |
|---|---------|---------|-----|--------------|
| V1 | **BLOCKER** | `modules/mydata/mydata.service.ts` (alle Fiscal-Writer: recordPaidOrder ~L1020, recordRefund ~L1300, recordCashMovement ~L1660, submit ~L2201, cancel ~L2540) | **Kein Country-Gate auf dem griechischen Fiscal-Pfad.** Veri*Factu gated auf `order.branch.country !== 'ES'` (verifiziert in `verifactu.service.ts:144,440`); myDATA prüft `branch.country` nirgends. Eine Nicht-GR-Filiale mit MyDataSettings signiert und übermittelt GR-Belege an die echte AADE-Queue. Muss vor jeder Produktiv-Inbetriebnahme von myDATA gefixt sein. | grep über gesamtes Modul: kein `country`-Check in Writer-Pfaden ✓ |
| V2 | **BLOCKER** | `modules/inventory/waste-entries.service.ts:242-305 (approve)` | **Waste-Freigabe nicht atomar.** Das `updateMany` auf `POSTED` läuft **vor** und außerhalb der `$transaction`, die erst danach `consumeStock` + `WasteLog` ausführt. Schlägt der Consume fehl (zu wenig Bestand, Deadlock), bleibt ein POSTEDer Eintrag ohne Lagerbewegung und ohne Log — Invariante „posted waste == einmal ausgebucht" gebrochen. Der Kommentar behauptet fälschlich „Same transaction, so a failed consume rolls the approval back". | Volltext gelesen ✓ — Kommentar widerlegt |
| V3 | **HIGH** | `app.module.ts:121` | **Kein Default-Deny.** Einziges `APP_GUARD` ist der ThrottlerGuard; jede Controller-Methode ohne explizites `@Auth()`/`@UseGuards` ist öffentlich. Schutz hängt an Handler-Disziplin. | grep `APP_GUARD` ✓ (nur Zeile 121) |
| V4 | **HIGH** | `modules/users/users.service.ts:204` + `auth/jwt.strategy.ts:67` | **Rechteentzug wirkt erst nach bis zu 12 h.** `sessionsValidFrom` wird nur bei Passwortwechsel gesetzt. Rollenwechsel, `isActive=false`, Override-Löschung, 2FA-Admin-Reset und `deleteOwnAccount` beenden laufende Cookies nicht → entzogene Rechte wirken bis zum JWT-Ablauf weiter. | grep + Kontext gelesen ✓ |
| V5 | **HIGH** | `modules/orders/orders.controller.ts:941-951` + `orders.service.ts:3226+` | **mergeOrders: nur `orders.edit`, kein Audit, kein Online-Gate.** Ein WAITER kann eine unangenommene ONLINE-Bestellung in eine Personal-Bestellung mergen (Items wandern, Quelle wird storniert) — ohne Audit-Zeile, im Unterschied zu jeder Schwester-Mutation. Umgeht die Acceptance-/Audit-Kontrollen für Online-Bestellungen. | Route + Service-Anfang gelesen ✓; kein `audit.record` im Merge-Pfad (grep leer) ✓ |
| V6 | **HIGH** | `modules/hr/hr.controller.ts:277-288` | **Payslip-IDOR.** `GET payroll/:id/lines/:userId/slip` verlangt nur `staff.payroll.view` + Branch-Zugriff; es fehlt der `userId === currentUser`-Check. Jeder Payroll-Betrachter liest jeden beliebigen Kollegen-Zettel (Netto, Abzüge, Name) durch Iterieren von userId. | Route gelesen ✓ |
| V7 | **MEDIUM-HIGH** | `modules/orders/orders.service.ts:3335-3356` | **customPrice ohne Untergrenze.** Staff-setzbarer Portionspreis wird unverändert als `portionBase` übernommen (0.00 möglich); umgeht `discounts.apply`/`maxManualDiscountPercent` vollständig. Zod-Bounds für `customPrice` konnten in diesem Lauf **nicht aufgefunden** werden (Schema-Definition nicht lokalisiert) — die Frage „negativ möglich?" bleibt offen und ist Teil der Fix-Vorarbeit. | buildLine gelesen ✓; Schema-Grenzen ungeprüft (offen) |

## 2. Befunde — Collector-gemeldet, nicht selbst nachgelesen (Rating unverändert übernommen, gekennzeichnet)

**Fiscal / Zahlungen (hohes Vertrauen, präzise file:line):**
- `verifactu.service.ts` verifyChain/exportXml: Chain-Scope ist (restaurant+NIF+environment), Verifikation filtert per branchId → falsche „record is missing"-Fehler bei Mehrfilial-Betrieben und unvollständige Export-Bundles (AEAT würde ablehnen). **HIGH** — vor Verlass auf „verify ok" fixen.
- `verifactu.service.ts`: Environment-/Prefix-Reset erlaubt zweites `<PrimerRegistro>` (Hash-Chain-Replay); Trailing-Truncation von verifyChain unentdeckt (kein Chain-Head-Check). **MEDIUM**
- `mydata.service.ts:2257/2380`: ungeschütztes `JSON.parse` der gespeicherten charge/payItems — korrupter Blob verbrennt alle 10 Retries → FAILED ohne klaren lastError (fiskalische Lücke). **HIGH**
- `gateway-payments.controller.ts:52-54` + `money.ts`: `refundSchema` ohne Währungsgranularitäts-Guard; `toMinor` rundet → Provider-Refund kann von lokaler Buchung abweichen. **HIGH**
- `gateway-payments.controller.ts:186-196`: `publicStatus`/`refresh` per roher UUID ohne Restaurant-Bindung (IDOR-Info-Leak bei geteilten `/pay/return`-Links). **HIGH/MEDIUM**
- Viva-Callback unauthentifiziert überschreibbar (note/providerRef), PENDING-Throw statt PENDING-Zustand, Token-Cache-Key über Secret-Länge, `rail` (CARD/IRIS) client-wählbar → myDATA-Zahlungsart 7/8 manipulierbar. **MEDIUM**

**Orders:** Order-ID nie gegen den autorisierten Branch geprüft — `assertAccess` validiert nur den **Query-Parameter** branchId gegen die Restaurant (verifiziert: `branch-access.service.ts` prüft nur branch∈restaurant, und Service-Filter ist `{id, branchId}` mit caller-geliefertem branchId). Innerhalb derselben Restaurant sind damit Filial-übergreifende Zugriffe für jede Filiale möglich, für die der Caller branchId kennt — Phase-1-Tenancy ist dokumentiert bewusst nur restaurantweit (Kommentar in branch-access.service.ts). **Rating: MEDIUM (Dokumentiertes Phase-1-Design), für gehostete Multi-Branch-Setups HIGH.** Split-Group-Checkout/CAS-Situation und USB-Claim-Race wurden als „wahrscheinlich sicher, Replay-Report inkonsistent" gemeldet — **nicht nachgelesen, offene Punkte.**

**Inventory (weitere):** `production.record` allein kann via OUTPUT Produktions-Lagerbestand münzen (umgeht `journal.manage`); Kosten-Sichtbarkeit via `production/exportCsv` ohne `production.report`-Gate; `setEnabled(restaurantId)` ohne Branch-Scope; GRN/Lieferantenrechnung ohne Supplier-Konsistenz (3-way-match); `cancelInvoice` TOCTOU + update-by-id ohne branchId; `recordPayment` in Float; purchase-request approve ohne Lock. **MEDIUM-Feld.**

**Auth/Core (weitere):** 2FA-Lockout nur in-memory (Reset per Neustart); Login-Timing-Oracle (1 Dummy-Compare bei n Kandidaten); `TWO_FACTOR_REQUIRED` als Passwort-Oracle; Cookie `Secure` default aus; `/api/uploads/` statisch ohne Auth; `InstanceOperatorGuard` bindet Betreiberrolle an Sortierung. **MEDIUM/LOW.**

**Peripherie:** public-menu Idempotenz-Replay bei `tableId: null` (fremde Bestellung + frisches ratingToken); `/status` ohne Throttle liefert Live-Bill ohne Session-Beweis; NFC-Cryptogram in Query-String; Bill-Share-Token 2 h non-revokabel; Kiosk `findByRequestId` ohne Session-Bindung. **MEDIUM-Feld.**

**MCP/AI/Sync:** MCP-Audit loggt rohe PII-Args; `/v1/ai/execute-action` vertraut client-geliefertem `actionPayload` (Approval nur client-seitig); `/v1/ai/chat` akzeptiert client-`system`-Rollen (Prompt-Injection); Sync-LWW vertraut Peer-Clock; `cancel()` attribuiert Webhook-Aktion beliebigen Staff. **MEDIUM/LOW. Keine unauthentifizierte RCE-Fläche am MCP (Design: SHA-256-Keys, per-Tool-Permission-Recheck, Audit).**

**Backend-Module:** Accounting-CSV-Parser handgestrickt (ignoriert Quotes → stille Betragsverschiebung); `skipDuplicates` verschluckt korrigierte Re-Imports; Bank-Texte ohne Formel-Guard → CSV-Injection im Export; Payroll-Mutationen nur `staff.manage` (Least-Privilege-Gap vs. Lese-Gate `staff.payroll.view`); `sendNow` = ungedrosselter Mail-Relay. **MEDIUM-Feld.**

**Web-Frontend:** Keine kritischen XSS-Sinks (kein `dangerouslySetInnerHTML`, konsequentes Escaping, Link-Allowlist im Markdown-Renderer — ausdrücklich positiv). Offen: `postMessage('print','*')`, ungeprüfte `window.location`-Navigation aus API-Antworten (checkoutUrl, Viva-DeepLink), keine CSP, ratingToken in localStorage. **MEDIUM/LOW.**

## 3. Verworfen / korrigiert bei Gegenlesen

- **„assertAccess prüft Order-Branch nicht"** (Orders-Collector, BLOCKING-Antrag): Mechanismus real, aber `branch-access.service.ts` dokumentiert Phase-1-Tenancy als bewusst restaurantweit (UserBranch existiert, wird noch nicht geprüft, ROADMAP-Eintrag). Kein Irrtum des Collectors, aber kein BLOCKER des Passes → als MEDIUM mit Bedingung geführt (V2-Tenor oben).
- **„mergeOrders fehlt komplett das Gate"**: teilweise falsch — `@Auth('orders.edit')` + `assertAccess` existieren. Real ist das Fehlen von Rolle/Audit/Acceptance-Gate (V5); das „komplett ungeschützt" der Rohmeldung wurde verworfen.
- Alle übrigen Collectoren-Meldungen wurden unverändert übernommen und in §2 als **nicht selbst nachgelesen** markiert — nichts davon wurde diskret „korrigiert", sondern transparent als Collector-Bericht gekennzeichnet.

## 4. Verifikations-Split (was dieser Pass beweist — und was nicht)

- **In diesem Pass bewiesen (statisch):** V1–V7 durch eigenes Nachlesen am file:line (V7 schema-seitig offen).
- **Nicht bewiesen:** Unit-/E2E-Tests, tsc, Laufzeitverhalten,Verhalten unter Nebenläufigkeit/Last — in diesem Pass wurde **kein** Test geschrieben und **kein** Fix implementiert (Bug-Hunt, kein Fix-Pass).
- **Braucht die laufende Instanz:** Settlement/Split-Group-CAS unter Last, USB-Claim-Race, NFC-Tap-Verbrennung, Viva-PENDING-Verhalten.
- **Braucht Provider-Sandbox:** myDATA-/fiskaltrust-Payloads, Veri*Factu-AEAT-Submission, Viva-Stati.
- **Nicht abgedeckt (Scope-Lücken, Follow-up-Pass empfohlen):** `marketing/`, `paging/`, `referrals/` Controller/Services; `src/backup/`, `src/audit/`, `src/system/`, `src/standalone/` (teils außerhalb `modules/`); Receipt-/KOT-HTML-Escaping (`escpos-receipt.ts`, `receipt.html.ts` nur gesichtet); `apps/web` nur Stichproben (~18 Dateien).

## 5. Empfohlene Reihenfolge

1. **V1** Country-Gate myDATA (vor jedem GR-Go-live) + **V2** Waste-Approve-Atomarität — beides klein, beides Blocker.
2. **V5/V6** Audit + Rolle für mergeOrders, Payslip-Selbst-Check — kleine Controller-Änderungen.
3. **V4** sessionsValidFrom bei Rollen-/Status-Änderungen; **V3** Default-Deny-Guard als strukturelle Härung.
4. Veri*Factu-Chain-Scope + Refund-Dezimalguard, dann das MEDIUM-Feld nach Priorität.

*Bericht erzeugt vom BSI-Bug-Hunt-Pass 2026-12-20; 9 Collector-Läufe, 6 Befunde selbst verifiziert.*

---

## Fix-Pass 2026-12-20 (Branch `fix/bsi-audit-blockers`, Commit `7dbe8e3`)

V1, V2, V5 und V6 wurden auf dem Fix-Branch geschlossen, jeder Fix einzeln **red-proven** (Spec rot auf revertiertem Code, grün auf gefixtem):

- **V1** — GR-Gate an allen myDATA-Writern (recordPaidOrder, recordRefund inkl. FAILED-Stub, CashMovement, Daily/Monthly/Yearly Closing), cancelReceipt, Auto-Closing-Cron (branch-Filter `country: 'GR'`) und `saveSettings` (verweigert Enable für Nicht-GR-Filialen).
- **V2** — Waste-Approve: POSTED-Claim + consumeStock + WasteLog jetzt in EINER `$transaction`; fehlgeschlagener Consume rollt die Freigabe zurück.
- **V5** — mergeOrders: verweigert unangenommene ONLINE-Bestellungen; schreibt die fehlende Audit-Zeile (`order.merged`).
- **V6** — Payslip: `userId === currentUser` erzwungen, sonst Forbidden.

**Beweis:** tsc Exit 0, Full-Jest 832 passed / 15 skipped, eslint sauber auf allen angefassten Dateien. Noch offen: V3 (Default-Deny-Guard), V4 (sessionsValidFrom), V7 (customPrice-Untergrenze) und das MEDIUM-Feld aus §2.

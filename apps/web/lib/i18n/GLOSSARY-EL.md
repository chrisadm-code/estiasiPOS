# Griechisches Glossar — Restaurant-POS (verbindlich)

Alle Übersetzungen müssen diese Begriffe verwenden. Keine Synonyme pro Bereich.

## Kernbegriffe

| En | El |
|---|---|
| Order | Παραγγελία |
| Table | Τραπέζι |
| Menu | Μενού |
| Point of Sale / POS | Ταμείο |
| Kitchen | Κουζίνα |
| Kitchen Display | Οθόνη κουζίνας |
| Inventory / Stock | Αποθήκη |
| Supplier | Προμηθευτής |
| Employee / Staff | Προσωπικό |
| Customer / Guest | Πελάτης |
| Reservation | Κράτηση |
| Discount | Έκπτωση |
| Refund | Επιστροφή χρημάτων |
| Tip | Φιλοδώρημα |
| Tax / VAT | ΦΠΑ |
| Total | Σύνολο |
| Subtotal | Υποσύνολο |
| Paid / Unpaid | Πληρωμένο / Απλήρωτο |
| Cash | Μετρητά |
| Card | Κάρτα |
| Print | Εκτύπωση |
| Receipt | Απόδειξη |
| Bill | Λογαριασμός |
| Takeaway | Πακέτο |
| Dine-in | Επιτόπου |
| Delivery | Διανομή |
| Open (order) | Ανοιχτή |
| Closed / Completed | Ολοκληρωμένη |
| Cancel | Άκυρο |
| Save | Αποθήκευση |
| Delete | Διαγραφή |
| Edit | Επεξεργασία |
| Add | Προσθήκη |
| Quantity | Ποσότητα |
| Price | Τιμή |
| Item | Είδος (Pl. Είδη) |
| Status | Κατάσταση |
| Search | Αναζήτηση |
| Confirm | Επιβεβαίωση |
| Yes / No | Ναι / Όχι |

## Stilregeln

- Gast-/Bedieneranzeige: Du-Form (εσύ), wie in der Sidebar. Höflich bleiben: „Παρακαλούμε".
- Plural von „Order": Παραγγελίες.
- „Αποθήκη" ist der Sidebar-Begriff für Inventory — NICHT „Στοκ" oder „Απόθεμα".
- Währungs-/Zahlen-Strings nicht übersetzen, nur Text.
- Platzhalter wie `{name}` unverändert übernehmen.
- Emoji, falls im Original vorhanden, unverändert übernehmen.

## Verdrahtungs-Konvention

- Neue Keys: flacher Namensraum pro Bereich, z. B. `orders.*`, `tables.*`, `menu.*`, `pos.*`.
- Werte in `apps/web/lib/i18n/dictionaries/el.json` (und NUR dort; en.json bleibt Referenz mit Fallback auf englischen Literal).
- Jeder Agent schreibt seine Keys in eine eigene Fragment-Datei `apps/web/lib/i18n/dictionaries/fragments/<bereich>.el.json`, damit sich niemand beim Schreiben in die Quere kommt. Das Merge macht der Koordinator.
- In den Komponenten: `const { t } = useI18n();` (aus `@/lib/i18n/context`), dann `t("<key>")` statt des englischen Literals. Strings mit Variablen: `t("key", { name })` mit `{name}`-Platzhalter im Wert.
- NICHT anfassen: `lib/i18n/*`, andere Bereiche, Backend, Tests, `tsc`-unabhängige Utilities.
- Attribute wie `aria-label` und Toast-Meldungen gehören auch zur Übersetzung, wenn sie Nutzer sichtbar/liest.
- Nicht übersetzen: technische IDs, URLs, Druckercodes, ESC/POS-Strings, Datenbankwerte.

import { z } from "zod";

// Multi-region tax support (2026-09-27). A branch picks a TaxRegime, which
// supplies sensible defaults for how the receipt labels tax and whether
// menu item prices already have tax baked in. See ARCHITECTURE.md and
// apps/backend/src/modules/orders/pricing.ts for the pricing-math side of
// this — this file is only the shared preset table + branch tax-settings
// DTO, used by both the API and the web app so the two never drift.

export const TAX_MODES = ["INCLUSIVE", "EXCLUSIVE"] as const;
export type TaxMode = (typeof TAX_MODES)[number];

export const TAX_REGIMES = [
  "INDIA_GST",
  "US_SALES_TAX",
  "EU_VAT",
  "ES_IVA",
  "CUSTOM",
] as const;
export type TaxRegime = (typeof TAX_REGIMES)[number];

export interface TaxRegimePreset {
  regime: TaxRegime;
  /** Shown in the Settings picker. */
  displayName: string;
  /** Default menu-item pricing mode for this regime. */
  defaultMode: TaxMode;
  /** What the receipt/POS calls the tax line, e.g. "GST", "VAT", "Sales Tax". */
  taxLabel: string;
  /** Label for the branch's tax registration number field. */
  taxIdLabel: string;
  /** India-only: split the tax line into CGST/SGST halves on receipts. */
  splitCgstSgst: boolean;
  /** A couple of illustrative example rates — NOT prescriptive or legal advice. */
  exampleRates: string;
  /** Suggested default country (ISO 3166-1 alpha-2) when this regime is picked. */
  defaultCountry: string;
}

export const TAX_REGIME_PRESETS: Record<TaxRegime, TaxRegimePreset> = {
  INDIA_GST: {
    regime: "INDIA_GST",
    displayName: "India — GST",
    defaultMode: "INCLUSIVE",
    taxLabel: "GST",
    taxIdLabel: "GSTIN",
    splitCgstSgst: true,
    exampleRates: "5% / 12% / 18% (typical restaurant slabs)",
    defaultCountry: "IN",
  },
  US_SALES_TAX: {
    regime: "US_SALES_TAX",
    displayName: "United States — Sales Tax",
    defaultMode: "EXCLUSIVE",
    taxLabel: "Sales Tax",
    taxIdLabel: "Sales Tax / EIN",
    splitCgstSgst: false,
    exampleRates: "Varies by state/city — commonly 6–10%",
    defaultCountry: "US",
  },
  EU_VAT: {
    regime: "EU_VAT",
    displayName: "European Union — VAT",
    defaultMode: "INCLUSIVE",
    taxLabel: "VAT",
    taxIdLabel: "VAT No.",
    splitCgstSgst: false,
    exampleRates: "Reduced rate often applies to dine-in food, e.g. 10% Germany / 10% Italy",
    defaultCountry: "DE",
  },
  ES_IVA: {
    regime: "ES_IVA",
    displayName: "Spain — IVA",
    defaultMode: "INCLUSIVE",
    taxLabel: "IVA",
    taxIdLabel: "NIF/CIF",
    splitCgstSgst: false,
    exampleRates: "10% (hospitality reduced rate) / 21% (general rate)",
    defaultCountry: "ES",
  },
  CUSTOM: {
    regime: "CUSTOM",
    displayName: "Custom",
    defaultMode: "INCLUSIVE",
    taxLabel: "Tax",
    taxIdLabel: "Tax ID",
    splitCgstSgst: false,
    exampleRates: "Set per menu item",
    defaultCountry: "IN",
  },
};

/** Effective receipt label for a branch: explicit taxLabel override wins, else the regime preset's. */
export function resolveTaxLabel(taxRegime: TaxRegime, taxLabel?: string | null): string {
  return taxLabel?.trim() || TAX_REGIME_PRESETS[taxRegime].taxLabel;
}

/** Effective tax-id field label for a branch. */
export function resolveTaxIdLabel(taxRegime: TaxRegime): string {
  return TAX_REGIME_PRESETS[taxRegime].taxIdLabel;
}

export const branchTaxSettingsSchema = z.object({
  country: z.string().length(2).optional(),
  taxRegime: z.enum(TAX_REGIMES).optional(),
  taxMode: z.enum(TAX_MODES).optional(),
  taxLabel: z.string().max(30).optional().nullable(),
  taxId: z.string().max(50).optional().nullable(),
});
export type BranchTaxSettingsDto = z.infer<typeof branchTaxSettingsSchema>;

/**
 * VAT percentages in force in Greece (EL).
 *
 * Source: European Commission, "VAT rates applied in EU member countries" —
 * standard 24%, reduced 6 / 13 / 17%, super-reduced 4%, plus the island rates
 * (17% standard, 9% reduced) and 0%. Kept as one list so the menu, the CSV
 * import and the myDATA charge-item mapping cannot drift apart: a rate outside
 * it can never be fiscalised, and fiskaltrust only says so after a full
 * submit round-trip ("VATRate ... is invalid for the given Type of VAT").
 */
export const GREEK_VAT_RATES = [0, 4, 6, 9, 13, 17, 24] as const;
export type GreekVatRate = (typeof GREEK_VAT_RATES)[number];

export function isGreekVatRate(rate: number): boolean {
  return (GREEK_VAT_RATES as readonly number[]).includes(rate);
}

/**
 * Whether a branch is fiscalised in Greece, so its articles may only carry
 * Greek VAT rates. Either the branch is declared Greek (country "GR") or a
 * myDATA connection is switched on for it — the latter matters because a
 * misconfigured country must not silently let a non-Greek rate through to a
 * myDATA submission.
 */
export function isGreekBranch(input: {
  country?: string | null;
  mydataEnabled?: boolean | null;
}): boolean {
  return (
    input.country?.toUpperCase() === "GR" || input.mydataEnabled === true
  );
}

/** User-facing reason a VAT rate cannot be used on a Greek branch. */
export function greekVatRateMessage(rate: number): string {
  return (
    `VAT rate ${rate}% does not exist in Greece. ` +
    `Valid Greek rates are ${GREEK_VAT_RATES.join(", ")}% — myDATA rejects every other rate.`
  );
}

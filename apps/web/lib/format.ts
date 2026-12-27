import { marketLocale } from "@estiasipos-restaurant/types";

// The restaurant's configured currency, set once by the app shell when settings load. Call sites that do not
// pass a currency (most of them) follow it instead of silently showing rupees.
let defaultCurrency = "INR";
export function setDefaultCurrency(code?: string | null): void {
  if (code && /^[A-Za-z]{3}$/.test(code)) defaultCurrency = code.toUpperCase();
}

/** The currently configured default currency ("INR" until settings load). */
export function getDefaultCurrency(): string {
  return defaultCurrency;
}

// Separators and symbol placement follow the MARKET the restaurant trades in,
// set from `branch.country` once settings load. A Greek taverna run with an
// English UI used to print `€3,000.00` — American grouping in a euro market
// where the bill reads `3.000,00 €`.
let defaultMarketCountry: string | null = null;
export function setDefaultMarketCountry(country?: string | null): void {
  defaultMarketCountry = country && /^[A-Za-z]{2}$/.test(country) ? country.toUpperCase() : null;
}

/** The currency-relevant market country, or null when none is configured. */
export function getDefaultMarketCountry(): string | null {
  return defaultMarketCountry;
}

// Fallback separators when no market is known: the UI language, set by the app
// shell the same way. The initial value keeps the previous output
// (`₹1,234.00`).
let defaultLocale = "en-IN";
export function setDefaultLocale(locale?: string | null): void {
  if (locale) defaultLocale = locale;
}

/** The locale `formatCurrency` falls back to when no market is configured. */
export function getDefaultLocale(): string {
  return defaultLocale;
}

/**
 * Locale to format money/numbers in.
 *
 * The market wins over the UI language: a Greek branch writes `3.000,00 €`
 * whether the cashier reads the app in Greek or in English. A page that knows
 * its own branch (a guest bill, the kiosk, the customer display) passes
 * `country` explicitly so it never depends on shell state. Only a branch with
 * neither falls back to the language's own convention.
 */
function resolveLocale(country: string | null | undefined, locale: string): string {
  return marketLocale(country) ?? marketLocale(defaultMarketCountry) ?? locale;
}

const GROUPING = {
  useGrouping: true,
  // Group from four digits on: es-ES and it-IT otherwise print `3000,00` where
  // the market writes `3.000,00`.
  minimumGroupingDigits: 1,
} as Intl.NumberFormatOptions;

export function formatCurrency(
  value: number | string,
  currency = defaultCurrency,
  locale = defaultLocale,
  country?: string | null,
): string {
  const amount = typeof value === "string" ? Number(value) : value;
  return new Intl.NumberFormat(resolveLocale(country, locale), {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    ...GROUPING,
  }).format(Number.isFinite(amount) ? amount : 0);
}

/**
 * A plain number in the market's separators (quantities, stock, decimals).
 *
 * `decimals` is the maximum; `minDecimals` (default: the same) is the floor.
 * A stock table that only wants "no more than 3 decimals" passes
 * `{ decimals: 3, minDecimals: 0 }` and keeps printing `12` as `12`, not
 * `12,000`.
 */
export function formatNumber(
  value: number | string | null | undefined,
  opts: { decimals?: number; minDecimals?: number; country?: string | null } = {},
): string {
  if (value === null || value === undefined || value === "") return "–";
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n)) return "–";
  const decimals = opts.decimals ?? 2;
  return new Intl.NumberFormat(resolveLocale(opts.country, defaultLocale), {
    minimumFractionDigits: opts.minDecimals ?? decimals,
    maximumFractionDigits: decimals,
    ...GROUPING,
  }).format(n);
}

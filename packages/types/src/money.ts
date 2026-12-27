// Market-driven money formatting (2026-12-27).
//
// Separators follow the MARKET a restaurant trades in, not the language its
// staff happens to read the UI in. A Greek taverna run with an English UI used
// to render `€3,000.00` on every screen and receipt — American grouping in a
// euro market, where the bill reads `3.000,00 €`.
//
// The branch country (ISO 3166-1 alpha-2, `branch.country`) selects a regional
// locale via `Intl.Locale('und-XX').maximize()` ("und-GR" -> "el-Grek-GR"), so
// there is no hand-maintained country table to go stale. An unknown country
// yields undefined and the caller falls back to the UI language — exactly the
// previous behaviour, so nothing regresses for a branch with no market set.

/** Indian grouping (1,23,456.00) is not the euro market's, and maximize() would
 * map IN to a Devanagari locale; keep the existing en-IN output there. */
const COUNTRY_OVERRIDES: Record<string, string> = {
  IN: 'en-IN',
};

/**
 * BCP-47 locale for a country, or undefined when the country is missing or the
 * runtime cannot resolve it.
 */
export function marketLocale(
  country: string | null | undefined,
): string | undefined {
  const cc = (country ?? '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return undefined;
  const override = COUNTRY_OVERRIDES[cc];
  if (override) return override;
  try {
    return new Intl.Locale(`und-${cc}`).maximize().toString();
  } catch {
    return undefined;
  }
}

/**
 * A money amount with the market's grouping and decimal marks, no currency
 * symbol (the caller owns the symbol, so it can fall back to a code like
 * "EUR " on a printer code page that cannot print "€").
 */
export function formatNumberForMarket(
  value: number | string,
  opts: {
    country?: string | null;
    locale?: string | null;
    decimals?: number;
  } = {},
): string {
  const n = typeof value === 'string' ? Number(value) : value;
  const decimals = opts.decimals ?? 2;
  const locale = marketLocale(opts.country) ?? opts.locale ?? undefined;
  const format = new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: true,
    // Group from four digits on. es-ES and it-IT otherwise print `3000,00`
    // where the market writes `3.000,00`; el-GR groups anyway.
    minimumGroupingDigits: 1,
  } as Intl.NumberFormatOptions);
  // fr-FR separates with U+202F, el-GR with U+00A0. Neither is in the printer
  // code pages, where one character must be one byte; a plain space keeps the
  // width and stays printable.
  return format.format(Number.isFinite(n) ? n : 0).replace(/[\u00a0\u202f]/g, ' ');
}

/** True when the market writes the currency symbol after the amount. */
export function currencySymbolAfter(
  locale?: string | null,
  currency = 'EUR',
): boolean {
  const parts = new Intl.NumberFormat(locale ?? undefined, {
    style: 'currency',
    currency,
    currencyDisplay: 'symbol',
  }).formatToParts(1);
  const index = parts.findIndex((p) => p.type === 'currency');
  return index >= 0 && index === parts.length - 1;
}

/**
 * A printed timestamp in the market's own order and clock (24-hour, no
 * seconds): GR `27/12/2026, 10:00`, DE `27.12.2026, 10:00`. Never the server's
 * US default `12/27/2026, 10:00:00 AM`.
 */
export function formatStampForMarket(
  date: Date | string,
  opts: { country?: string | null; locale?: string | null; timeZone?: string | null } = {},
): string {
  const locale = marketLocale(opts.country) ?? opts.locale ?? undefined;
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: opts.timeZone ?? undefined,
  })
    .format(new Date(date))
    .replace(/[\u00a0\u202f]/g, ' ');
}

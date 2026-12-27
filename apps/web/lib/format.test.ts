import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatCurrency,
  formatNumber,
  getDefaultCurrency,
  getDefaultLocale,
  getDefaultMarketCountry,
  setDefaultCurrency,
  setDefaultLocale,
  setDefaultMarketCountry,
} from "./format.ts";

/** Collapse the NBSP/narrow-NBSP a locale may use as a group separator. */
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");

test("getDefaultCurrency reports the configured default", () => {
  try {
    setDefaultCurrency("EUR");
    assert.equal(getDefaultCurrency(), "EUR");
    setDefaultCurrency(null);
    assert.equal(getDefaultCurrency(), "EUR"); // invalid/missing does not reset
  } finally {
    setDefaultCurrency("INR");
  }
  assert.equal(getDefaultCurrency(), "INR");
});

test("formatCurrency follows the configured default currency", () => {
  try {
    setDefaultCurrency("EUR");
    assert.match(formatCurrency(12.5), /€/);
    assert.doesNotMatch(formatCurrency(12.5), /₹/);
    setDefaultCurrency("not-a-code");
    assert.match(formatCurrency(12.5), /€/); // invalid codes are ignored
    assert.match(formatCurrency(12.5, "INR"), /₹/); // an explicit currency still wins
  } finally {
    setDefaultCurrency("INR");
  }
});

test("formatCurrency follows the UI language when no market is set", () => {
  try {
    setDefaultMarketCountry(null);
    setDefaultCurrency("EUR");
    setDefaultLocale("el-GR");
    assert.equal(getDefaultLocale(), "el-GR");
    // Greek puts the symbol last and uses a decimal comma. The old hardcoded
    // en-IN formatter produced "€12.50" on a Greek screen.
    assert.equal(plain(formatCurrency(12.5)), "12,50 €");
    assert.match(formatCurrency(1234.5), /1\.234,50/);
    setDefaultLocale("en-GB");
    assert.equal(formatCurrency(12.5), "€12.50");
    // An invalid/empty tag leaves the last one in place rather than breaking money.
    setDefaultLocale(null);
    assert.equal(getDefaultLocale(), "en-GB");
  } finally {
    setDefaultMarketCountry(null);
    setDefaultLocale("en-IN");
    setDefaultCurrency("INR");
  }
});

test("the market beats the UI language: a Greek branch writes 3.000,00 € in English", () => {
  try {
    setDefaultCurrency("EUR");
    setDefaultMarketCountry("GR");
    // The cashier reading the app in English must still see the euro format.
    setDefaultLocale("en-GB");
    assert.equal(getDefaultMarketCountry(), "GR");
    assert.equal(plain(formatCurrency(3000)), "3.000,00 €");
    assert.equal(plain(formatCurrency(1234567.5)), "1.234.567,50 €");
    // Lower case and an unknown value are handled, not thrown at.
    setDefaultMarketCountry("gr");
    assert.equal(plain(formatCurrency(3000)), "3.000,00 €");
    setDefaultMarketCountry("not-a-country");
    assert.equal(getDefaultMarketCountry(), null);
  } finally {
    setDefaultMarketCountry(null);
    setDefaultLocale("en-IN");
    setDefaultCurrency("INR");
  }
});

test("India keeps its own grouping, and an explicit country wins over the shell default", () => {
  try {
    setDefaultCurrency("EUR");
    setDefaultMarketCountry("IN");
    // 1,23,456.00 is the Indian market's grouping; it must not become European.
    assert.equal(formatCurrency(123456), "€1,23,456.00");
    // A page that knows its own branch passes the country directly.
    assert.equal(plain(formatCurrency(3000, "EUR", undefined, "DE")), "3.000,00 €");
    assert.equal(plain(formatCurrency(3000, "EUR", undefined, "FR")), "3 000,00 €");
  } finally {
    setDefaultMarketCountry(null);
    setDefaultLocale("en-IN");
    setDefaultCurrency("INR");
  }
});

test("formatNumber groups the market's way for plain quantities", () => {
  try {
    setDefaultMarketCountry("GR");
    assert.equal(plain(formatNumber(1234.5)), "1.234,50");
    assert.equal(plain(formatNumber("2000", { decimals: 3 })), "2.000,000");
    // A stock table wants "up to three decimals", not three forced ones.
    assert.equal(plain(formatNumber(12, { decimals: 3, minDecimals: 0 })), "12");
    assert.equal(plain(formatNumber(12.5, { decimals: 3, minDecimals: 0 })), "12,5");
    assert.equal(formatNumber(null), "–");
    assert.equal(formatNumber(""), "–");
    assert.equal(formatNumber("not a number"), "–");
    // An explicit country overrides the shell default.
    assert.equal(plain(formatNumber(3000, { country: "GB" })), "3,000.00");
  } finally {
    setDefaultMarketCountry(null);
    setDefaultLocale("en-IN");
  }
});

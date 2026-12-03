import { esc } from './dom.js';

/** Parse anything into a finite number, or 0. */
export const num = (value) => {
  const x = parseFloat(value);
  return Number.isFinite(x) ? x : 0;
};

/** Short random id for new items. */
export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36);

/**
 * Format an amount in a currency. With no `digits`, whole amounts show no
 * decimals and anything else shows two.
 */
export function money(value, currency, digits) {
  const d = digits ?? (Math.abs(value - Math.round(value)) < 0.005 ? 0 : 2);
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    }).format(value);
  } catch {
    return value.toFixed(d);
  }
}

/** Compact amount such as "$54.5K". */
export function compact(value, currency) {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(value);
  } catch {
    return money(value, currency, 0);
  }
}

/** HTML-escaped currency amount. */
export const moneyHtml = (value, currency, digits) => esc(money(value, currency, digits));

/** Ratio to a percentage string with one decimal, e.g. 0.338 -> "33.8%". */
export const pct = (ratio) => (Number.isFinite(ratio) ? Math.round(ratio * 1000) / 10 : 0) + '%';

/** Today at local midnight. */
export const today = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

/** "2026-12" for a date. */
export const yearMonth = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');

/** "2026-12-03" for a date, in local time. */
export const isoDate = (d) => yearMonth(d) + '-' + String(d.getDate()).padStart(2, '0');

/** Parse "YYYY-MM-DD" as a local date (not UTC), or null. */
export function parseDate(text) {
  const [y, m, d] = String(text).split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
}

/** "3 Dec", or "3 Dec 2027" when not this year. */
export const shortDate = (d) =>
  d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  });

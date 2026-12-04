import { CURRENCIES, guessCurrency } from './constants.js';
import { num, uid, yearMonth, parseDate, isoDate } from '../lib/format.js';

const KINDS = ['card', 'account', 'invest'];

export const isCredit = (item) => item.kind === 'card' && item.type !== 'Debit';

/** Clean up stored or restored data into { currency, items, linkedPaid? }. */
export function normalize(data, fallbackCurrency = guessCurrency()) {
  const linkedPaid = data?.linkedPaid && typeof data.linkedPaid === 'object' && !Array.isArray(data.linkedPaid) ? { linkedPaid: { ...data.linkedPaid } } : {};
  return {
    ...linkedPaid,
    currency: CURRENCIES.includes(data?.currency) ? data.currency : fallbackCurrency,
    items: Array.isArray(data?.items)
      ? data.items
          .filter((x) => x && typeof x === 'object' && KINDS.includes(x.kind) && !x.linked)
          .map((x) => ({ ...x, id: String(x.id || uid()) }))
      : [],
  };
}

/**
 * Totals across all items.
 * cash: non-loan account balances; inv/cost: investment value and amount invested;
 * cc: credit card balances; loan: loan balances; al: allocation of assets by category.
 */
export function totals(items) {
  let cash = 0, inv = 0, cost = 0, cc = 0, loan = 0;
  const al = {};
  const add = (key, value) => {
    if (value > 0) al[key] = (al[key] || 0) + value;
  };
  for (const i of items) {
    if (isCredit(i)) cc += num(i.balance);
    if (i.kind === 'account') {
      if (i.type === 'Loan') loan += num(i.balance);
      else {
        cash += num(i.balance);
        add(i.type === 'Fixed deposit' ? 'Fixed deposits' : 'Cash', num(i.balance));
      }
    }
    if (i.kind === 'invest') {
      inv += num(i.value);
      cost += num(i.invested);
      add(i.type || 'Other', num(i.value));
    }
  }
  return { cash, inv, cost, cc, loan, debt: cc + loan, net: cash + inv - cc - loan, al };
}

/** The next date on or after `from` that falls on day-of-month `day` (clamped to short months). */
export function nextDue(day, from) {
  const make = (y, m) => new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()));
  let d = make(from.getFullYear(), from.getMonth());
  if (d < from) d = make(from.getFullYear(), from.getMonth() + 1);
  return d;
}

/**
 * Upcoming payments and deposit maturities, unpaid first, then by date.
 * Each entry: { i: item, d: date, paid, amt, what, info }.
 */
export function dues(items, from) {
  const out = [];
  for (const i of items) {
    const day = parseInt(i.dueDay, 10);
    const owesCard = isCredit(i) && num(i.balance) > 0;
    const isLoan = i.kind === 'account' && i.type === 'Loan';
    if (day >= 1 && day <= 31 && (owesCard || isLoan)) {
      const d = nextDue(day, from);
      out.push({
        i,
        d,
        paid: i.paidFor === yearMonth(d),
        amt: isCredit(i) ? num(i.minDue) || num(i.balance) : num(i.minDue),
        what: isCredit(i) ? 'Card payment' : 'Loan payment',
      });
    }
    if (i.kind === 'account' && i.type === 'Fixed deposit') {
      const d = parseDate(i.matures);
      if (d && d >= from && (d - from) / 864e5 <= 90) out.push({ i, d, info: true, amt: num(i.balance), what: 'Deposit matures' });
    }
  }
  return out.sort((a, b) => (a.paid ? 1 : 0) - (b.paid ? 1 : 0) || a.d - b.d);
}

/** Example data so people can look around before entering their own. */
export function sampleData(from) {
  const day = (k) => ((from.getDate() + k - 1) % 28) + 1;
  const matures = new Date(from);
  matures.setDate(matures.getDate() + 45);
  return [
    { kind: 'card', name: 'Everyday cashback', issuer: 'Sample Bank', type: 'Credit', network: 'Visa', last4: '4821', limit: 5000, balance: 1240, minDue: 60, dueDay: day(4) },
    { kind: 'card', name: 'Travel rewards', issuer: 'Example Card Co.', type: 'Credit', network: 'Mastercard', last4: '7730', limit: 8000, balance: 3150, minDue: 120, dueDay: day(17) },
    { kind: 'card', name: 'Debit card', issuer: 'Sample Bank', type: 'Debit', network: 'Visa', last4: '1094' },
    { kind: 'account', name: 'Main savings', bank: 'Sample Bank', type: 'Savings', last4: '5512', balance: 8400, rate: 3.5 },
    { kind: 'account', name: 'Bills account', bank: 'Sample Bank', type: 'Checking / current', last4: '2087', balance: 2150 },
    { kind: 'account', name: '1-year deposit', bank: 'Sample Bank', type: 'Fixed deposit', balance: 5000, rate: 6.8, matures: isoDate(matures) },
    { kind: 'account', name: 'Car loan', bank: 'Example Finance', type: 'Loan', balance: 6200, rate: 9.2, minDue: 310, dueDay: day(10) },
    { kind: 'invest', name: 'Global index fund', type: 'ETFs', platform: 'Sample Broker', invested: 9000, value: 11250, units: 42 },
    { kind: 'invest', name: 'Retirement fund', type: 'Retirement', platform: 'Employer plan', invested: 18000, value: 21400 },
    { kind: 'invest', name: 'Tech shares', type: 'Stocks', platform: 'Sample Broker', invested: 4000, value: 3620, units: 15 },
    { kind: 'invest', name: 'Gold savings', type: 'Gold', platform: 'Sample Broker', invested: 1500, value: 1760 },
    { kind: 'invest', name: 'Bitcoin', type: 'Crypto', platform: 'Example Exchange', invested: 800, value: 950, units: 0.012 },
  ].map((x) => ({ ...x, id: uid(), sample: true }));
}

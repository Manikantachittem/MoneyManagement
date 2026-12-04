/**
 * Turn Plaid responses into the app's item shape. Pure functions, no network, so they can be unit tested.
 *
 * App items look like the ones people add by hand ({ kind, name, type, last4, balance, ... }),
 * plus: linked: true, itemId (the Plaid Item), accountId, institution, currency.
 */

const round = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : 0);

const DEPOSIT_TYPE = {
  savings: 'Savings',
  'money market': 'Savings',
  hsa: 'Savings',
  checking: 'Checking / current',
  cd: 'Fixed deposit',
  paypal: 'Wallet',
  prepaid: 'Wallet',
  'cash management': 'Checking / current',
  ebt: 'Wallet',
};

const RETIREMENT = /401|403|457|ira|roth|pension|retirement|rrsp|rrif|tfsa|lira|lrif|sipp|isa|keogh|sep|simple|thrift|tsp|rdsp|resp|lif|prif|rlif|rrif|sarsep|profit sharing|non-taxable brokerage/i;

function investType(subtype, holdings) {
  if (subtype && RETIREMENT.test(subtype)) return 'Retirement';
  if (subtype && /crypto/i.test(subtype)) return 'Crypto';
  if (subtype && /education|529|ugma|utma/i.test(subtype)) return 'Other';
  // Pick the biggest holding's security type for plain brokerage accounts.
  const top = [...holdings].sort((a, b) => b.value - a.value)[0];
  const t = top?.securityType;
  if (t === 'etf') return 'ETFs';
  if (t === 'mutual fund') return 'Mutual funds';
  if (t === 'fixed income') return 'Bonds';
  if (t === 'cryptocurrency') return 'Crypto';
  return 'Stocks';
}

/** Day of month (1-31) from 'YYYY-MM-DD', or ''. */
const dayOf = (date) => (date && /^\d{4}-\d{2}-(\d{2})$/.test(date) ? parseInt(date.slice(8), 10) : '');
/** 'YYYY-MM' from 'YYYY-MM-DD', or ''. */
const monthOf = (date) => (date && /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : '');

/**
 * Build app items for one Plaid Item.
 * accounts: /accounts/get accounts; institution: display name;
 * holdings, securities: from /investments/holdings/get (optional);
 * credit: liabilities.credit from /liabilities/get (optional).
 */
export function toItems({ itemId, institution, accounts = [], holdings = [], securities = [], credit = [] }) {
  const sec = new Map(securities.map((s) => [s.security_id, s]));
  const creditBy = new Map(credit.map((c) => [c.account_id, c]));
  const base = (a) => ({
    id: 'plaid-' + a.account_id,
    linked: true,
    itemId,
    accountId: a.account_id,
    institution: institution || '',
    name: a.official_name || a.name || 'Account',
    currency: a.balances?.iso_currency_code || a.balances?.unofficial_currency_code || '',
    last4: /^\d{4}$/.test(a.mask || '') ? a.mask : '',
  });

  const out = [];
  for (const a of accounts) {
    const current = round(a.balances?.current ?? a.balances?.available ?? 0);
    if (a.type === 'depository') {
      out.push({ ...base(a), kind: 'account', type: DEPOSIT_TYPE[a.subtype] || 'Savings', bank: institution || '', balance: current });
    } else if (a.type === 'credit') {
      const c = creditBy.get(a.account_id) || {};
      const due = c.next_payment_due_date || '';
      // Paid for this cycle when a payment landed after the last statement was issued.
      const paid = c.last_payment_date && c.last_statement_issue_date && c.last_payment_date >= c.last_statement_issue_date;
      out.push({
        ...base(a),
        kind: 'card',
        type: 'Credit',
        issuer: institution || '',
        balance: current,
        limit: round(a.balances?.limit ?? 0) || '',
        minDue: c.minimum_payment_amount != null ? round(c.minimum_payment_amount) : '',
        dueDay: dayOf(due),
        paidFor: paid && due ? monthOf(due) : '',
      });
    } else if (a.type === 'loan') {
      out.push({ ...base(a), kind: 'account', type: 'Loan', bank: institution || '', balance: Math.abs(current) });
    } else if (a.type === 'investment' || a.type === 'brokerage') {
      const mine = holdings
        .filter((h) => h.account_id === a.account_id)
        .map((h) => {
          const s = sec.get(h.security_id) || {};
          return {
            name: s.name || s.ticker_symbol || 'Holding',
            ticker: s.ticker_symbol || '',
            securityType: s.type || '',
            units: round(h.quantity),
            value: round(h.institution_value ?? (h.quantity || 0) * (h.institution_price || 0)),
            cost: h.cost_basis != null ? round(h.cost_basis) : null,
          };
        });
      const value = mine.length ? round(mine.reduce((s, h) => s + h.value, 0)) : current;
      const withCost = mine.filter((h) => h.cost != null);
      // Only show "invested" when every holding has a cost basis, so gains aren't overstated.
      const invested = mine.length && withCost.length === mine.length ? round(withCost.reduce((s, h) => s + h.cost, 0)) : '';
      out.push({
        ...base(a),
        kind: 'invest',
        type: investType(a.subtype, mine),
        platform: institution || '',
        value,
        invested,
        holdings: mine
          .sort((x, y) => y.value - x.value)
          .slice(0, 50)
          .map(({ securityType, ...h }) => h),
      });
    }
    // Other account types (e.g. "other") are skipped.
  }
  return out;
}

/** Plaid error codes that mean the person has to sign in to their bank again. */
export const NEEDS_RELOGIN = new Set(['ITEM_LOGIN_REQUIRED', 'PENDING_EXPIRATION', 'PENDING_DISCONNECT', 'INVALID_CREDENTIALS', 'INVALID_MFA', 'USER_PERMISSION_REVOKED']);

/** Product errors that just mean "this bank doesn't offer that", not a broken link. */
export const NOT_SUPPORTED = new Set(['PRODUCTS_NOT_SUPPORTED', 'PRODUCT_NOT_READY', 'NO_INVESTMENT_ACCOUNTS', 'NO_LIABILITY_ACCOUNTS', 'NO_INVESTMENT_AUTH_ACCOUNTS', 'ADDITIONAL_CONSENT_REQUIRED', 'INVALID_PRODUCT']);

/** Pull Plaid's error code out of an axios error from the Plaid SDK. */
export const plaidErrorCode = (err) => err?.response?.data?.error_code || '';

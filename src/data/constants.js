export const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD', 'SGD', 'AED', 'JPY', 'CHF', 'NZD', 'ZAR', 'HKD', 'SEK'];

const REGION_CURRENCY = {
  US: 'USD', GB: 'GBP', IN: 'INR', CA: 'CAD', AU: 'AUD', SG: 'SGD', AE: 'AED', JP: 'JPY', CH: 'CHF', NZ: 'NZD',
  ZA: 'ZAR', HK: 'HKD', SE: 'SEK', DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', IE: 'EUR', BE: 'EUR',
  AT: 'EUR', PT: 'EUR', FI: 'EUR',
};

/** Best guess at the viewer's currency from the browser language, e.g. en-IN -> INR. */
export function guessCurrency(language = globalThis.navigator?.language || '') {
  const region = (language.split('-')[1] || '').toUpperCase();
  return REGION_CURRENCY[region] || 'USD';
}

export const LOCAL_STORAGE_KEY = 'my-money-v1';

export const TYPES = {
  card: ['Credit', 'Debit'],
  account: ['Savings', 'Checking / current', 'Fixed deposit', 'Wallet', 'Loan'],
  invest: ['Stocks', 'Mutual funds', 'ETFs', 'Bonds', 'Retirement', 'Crypto', 'Gold', 'Real estate', 'Other'],
};

export const KIND_NAME = { card: 'card', account: 'account', invest: 'investment' };

/**
 * Form fields per kind.
 * k: key, l: label, t: input type, opt: select options, req: required,
 * wide: spans both columns, ph: placeholder, if: "field=value" to show conditionally.
 */
export const FIELDS = {
  card: [
    { k: 'name', l: 'Card name', req: true, wide: true, ph: 'e.g. Travel rewards' },
    { k: 'issuer', l: 'Bank or issuer' },
    { k: 'type', l: 'Type', opt: TYPES.card },
    { k: 'network', l: 'Network', opt: ['Visa', 'Mastercard', 'RuPay', 'Amex', 'Discover', 'Other'] },
    { k: 'last4', l: 'Last 4 digits only', t: 'last4' },
    { k: 'limit', l: 'Credit limit', t: 'money', if: 'type=Credit' },
    { k: 'balance', l: 'Amount owed now', t: 'money', if: 'type=Credit' },
    { k: 'minDue', l: 'Minimum due', t: 'money', if: 'type=Credit' },
    { k: 'dueDay', l: 'Payment due day (1 to 31)', t: 'day', if: 'type=Credit' },
    { k: 'note', l: 'Note', wide: true },
  ],
  account: [
    { k: 'name', l: 'Account name', req: true, wide: true, ph: 'e.g. Main savings' },
    { k: 'bank', l: 'Bank' },
    { k: 'type', l: 'Type', opt: TYPES.account },
    { k: 'last4', l: 'Account last 4 digits', t: 'last4' },
    { k: 'balance', l: 'Balance (amount owed for a loan)', t: 'money' },
    { k: 'rate', l: 'Interest rate %', t: 'num' },
    { k: 'matures', l: 'Matures on', t: 'date', if: 'type=Fixed deposit' },
    { k: 'minDue', l: 'Monthly payment', t: 'money', if: 'type=Loan' },
    { k: 'dueDay', l: 'Payment due day (1 to 31)', t: 'day', if: 'type=Loan' },
    { k: 'note', l: 'Note', wide: true },
  ],
  invest: [
    { k: 'name', l: 'Holding', req: true, wide: true, ph: 'e.g. Global index fund' },
    { k: 'type', l: 'Type', opt: TYPES.invest },
    { k: 'platform', l: 'Platform or broker' },
    { k: 'invested', l: 'Amount invested', t: 'money' },
    { k: 'value', l: 'Current value', t: 'money' },
    { k: 'units', l: 'Units or quantity', t: 'num' },
    { k: 'note', l: 'Note', wide: true },
  ],
};

/** Chart colours for the allocation ring. */
export const PALETTE = ['#6366f1', '#22d3ee', '#34d399', '#f59e0b', '#f472b6', '#facc15', '#a78bfa', '#fb923c', '#94a3b8', '#2dd4bf'];

/** Card face gradients by network. */
export const CARD_GRADIENTS = {
  Visa: 'linear-gradient(135deg,#0ea5e9,#6366f1)',
  Mastercard: 'linear-gradient(135deg,#1e293b,#475569)',
  Amex: 'linear-gradient(135deg,#0f766e,#22d3ee)',
  RuPay: 'linear-gradient(135deg,#ea580c,#7c3aed)',
  Discover: 'linear-gradient(135deg,#b45309,#f59e0b)',
};
export const DEFAULT_CARD_GRADIENT = 'linear-gradient(135deg,#4f46e5,#7c3aed)';

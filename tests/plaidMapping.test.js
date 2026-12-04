import { describe, it, expect } from 'vitest';
import { toItems } from '../functions/mapping.js';
import { normalize, totals } from '../src/data/finance.js';

const acct = (id, type, subtype, balances, extra = {}) => ({ account_id: id, type, subtype, mask: '0000', name: id, balances: { iso_currency_code: 'USD', ...balances }, ...extra });

describe('Plaid accounts to app items', () => {
  const items = toItems({
    itemId: 'item1',
    institution: 'First Platypus Bank',
    accounts: [
      acct('chk', 'depository', 'checking', { current: 110.5, available: 100 }),
      acct('sav', 'depository', 'savings', { current: 210 }),
      acct('cc', 'credit', 'credit card', { current: 410, limit: 2000 }, { mask: '3333' }),
      acct('mort', 'loan', 'mortgage', { current: 56302.06 }),
      acct('ira', 'investment', 'ira', { current: 320.76 }),
      acct('brk', 'investment', 'brokerage', { current: 999 }),
      acct('odd', 'other', 'other', { current: 5 }),
    ],
    holdings: [
      { account_id: 'brk', security_id: 's1', quantity: 10, institution_value: 500, cost_basis: 400 },
      { account_id: 'brk', security_id: 's2', quantity: 2, institution_price: 100, cost_basis: 150 },
    ],
    securities: [
      { security_id: 's1', name: 'Total Market ETF', ticker_symbol: 'VTI', type: 'etf' },
      { security_id: 's2', name: 'Acme Inc', ticker_symbol: 'ACME', type: 'equity' },
    ],
    credit: [{ account_id: 'cc', minimum_payment_amount: 20, next_payment_due_date: '2026-12-15', last_payment_date: '2026-12-02', last_statement_issue_date: '2026-11-20' }],
  });
  const by = (id) => items.find((i) => i.accountId === id);

  it('maps account types and tags them as linked', () => {
    expect(items).toHaveLength(6);
    expect(by('odd')).toBeUndefined();
    expect(by('chk')).toMatchObject({ kind: 'account', type: 'Checking / current', balance: 110.5, linked: true, itemId: 'item1', currency: 'USD', last4: '0000' });
    expect(by('sav').type).toBe('Savings');
    expect(by('mort')).toMatchObject({ kind: 'account', type: 'Loan', balance: 56302.06 });
    expect(by('ira')).toMatchObject({ kind: 'invest', type: 'Retirement', value: 320.76, invested: '' });
  });

  it('fills card limit, minimum due, due day and paid state', () => {
    expect(by('cc')).toMatchObject({ kind: 'card', type: 'Credit', balance: 410, limit: 2000, minDue: 20, dueDay: 15, paidFor: '2026-12', last4: '3333' });
  });

  it('sums holdings into value and cost', () => {
    expect(by('brk')).toMatchObject({ value: 700, invested: 550, type: 'ETFs' });
    expect(by('brk').holdings[0]).toEqual({ name: 'Total Market ETF', ticker: 'VTI', units: 10, value: 500, cost: 400 });
  });

  it('works with the existing totals', () => {
    const T = totals(items);
    expect(T.cash).toBe(320.5);
    expect(T.cc).toBe(410);
    expect(T.inv).toBeCloseTo(1020.76);
  });
});

describe('normalize with linked data', () => {
  it('keeps linkedPaid and never saves linked items into the vault', () => {
    const d = normalize({ currency: 'USD', linkedPaid: { 'plaid-cc': '2026-12' }, items: [{ kind: 'card', name: 'a' }, { kind: 'card', name: 'b', linked: true }] });
    expect(d.linkedPaid).toEqual({ 'plaid-cc': '2026-12' });
    expect(d.items.map((i) => i.name)).toEqual(['a']);
  });
});

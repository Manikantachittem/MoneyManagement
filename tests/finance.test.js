import { describe, it, expect } from 'vitest';
import { totals, nextDue, dues, normalize, sampleData, isCredit } from '../src/data/finance.js';

const items = [
  { kind: 'card', type: 'Credit', name: 'A', balance: 1000, limit: 5000, minDue: 50, dueDay: 10 },
  { kind: 'card', type: 'Debit', name: 'B', balance: 999 },
  { kind: 'account', type: 'Savings', name: 'S', balance: 2000 },
  { kind: 'account', type: 'Fixed deposit', name: 'FD', balance: 3000, matures: '2026-12-20' },
  { kind: 'account', type: 'Loan', name: 'L', balance: 4000, minDue: 200, dueDay: 31 },
  { kind: 'invest', type: 'ETFs', name: 'I', invested: 900, value: 1200 },
];

describe('totals', () => {
  it('adds up assets, debts and net worth', () => {
    const t = totals(items);
    expect(t.cash).toBe(5000);
    expect(t.inv).toBe(1200);
    expect(t.cost).toBe(900);
    expect(t.cc).toBe(1000); // debit card balance is ignored
    expect(t.loan).toBe(4000);
    expect(t.debt).toBe(5000);
    expect(t.net).toBe(1200);
    expect(t.al).toEqual({ Cash: 2000, 'Fixed deposits': 3000, ETFs: 1200 });
  });

  it('treats text and blanks as numbers safely', () => {
    expect(totals([{ kind: 'account', type: 'Savings', balance: '12.5' }, { kind: 'account', type: 'Savings', balance: '' }]).cash).toBe(12.5);
  });
});

describe('nextDue', () => {
  it('uses this month when the day has not passed', () => {
    expect(nextDue(10, new Date(2026, 11, 3))).toEqual(new Date(2026, 11, 10));
  });
  it('rolls to next month when the day has passed', () => {
    expect(nextDue(2, new Date(2026, 11, 3))).toEqual(new Date(2027, 0, 2));
  });
  it('clamps to the end of short months', () => {
    expect(nextDue(31, new Date(2027, 1, 1))).toEqual(new Date(2027, 1, 28));
  });
});

describe('dues', () => {
  const from = new Date(2026, 11, 3);
  it('lists card and loan payments and deposit maturities in date order', () => {
    const list = dues(items, from);
    expect(list.map((x) => x.i.name)).toEqual(['A', 'FD', 'L']);
    expect(list[0].amt).toBe(50);
    expect(list[1].info).toBe(true);
  });
  it('puts paid items last', () => {
    const paid = items.map((i) => (i.name === 'A' ? { ...i, paidFor: '2026-12' } : i));
    const list = dues(paid, from);
    expect(list.at(-1).i.name).toBe('A');
    expect(list.at(-1).paid).toBe(true);
  });
});

describe('normalize', () => {
  it('drops unknown kinds and fills ids', () => {
    const d = normalize({ currency: 'INR', items: [{ kind: 'card', name: 'x' }, { kind: 'nope' }, null] }, 'USD');
    expect(d.currency).toBe('INR');
    expect(d.items).toHaveLength(1);
    expect(d.items[0].id).toBeTruthy();
  });
  it('falls back to the given currency', () => {
    expect(normalize({ currency: 'XXX' }, 'EUR')).toEqual({ currency: 'EUR', items: [] });
  });
});

describe('sampleData', () => {
  it('marks every sample item and includes each kind', () => {
    const s = sampleData(new Date(2026, 11, 3));
    expect(s.every((i) => i.sample)).toBe(true);
    expect(new Set(s.map((i) => i.kind))).toEqual(new Set(['card', 'account', 'invest']));
    expect(s.filter(isCredit)).toHaveLength(2);
  });
});

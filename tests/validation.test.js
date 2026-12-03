import { describe, it, expect } from 'vitest';
import { emailProblem, buildItem, looksLikeFullNumber } from '../src/data/validation.js';
import { FIELDS } from '../src/data/constants.js';

describe('emailProblem', () => {
  it('accepts a normal address', () => {
    expect(emailProblem('mani@realmail.com')).toBe('');
  });
  it.each([
    ['abc@xyz', "doesn't look like a real email"],
    ['a..b@mail.com', "doesn't look like a real email"],
    ['a@-bad.com', "domain doesn't look right"],
    ['a@gmial.com', 'Did you mean a@gmail.com?'],
    ['a@example.com', 'Test addresses'],
    ['a@mailinator.com', 'Disposable'],
  ])('rejects %s', (email, message) => {
    expect(emailProblem(email)).toContain(message);
  });
});

describe('looksLikeFullNumber', () => {
  it('spots card numbers with or without spaces', () => {
    expect(looksLikeFullNumber('4111 1111 1111 1111')).toBe(true);
    expect(looksLikeFullNumber('4111-1111-1')).toBe(true);
    expect(looksLikeFullNumber('Card 4821')).toBe(false);
  });
});

describe('buildItem', () => {
  const card = (values, hidden) => buildItem(FIELDS.card, values, { kind: 'card', id: 'x' }, hidden);

  it('builds a card and converts numbers', () => {
    const { item, error } = card({ name: 'Visa', type: 'Credit', last4: '1234', limit: '5000', balance: '12.5', dueDay: '7' });
    expect(error).toBeUndefined();
    expect(item).toMatchObject({ name: 'Visa', last4: '1234', limit: 5000, balance: 12.5, dueDay: 7 });
  });
  it('clears fields that are hidden', () => {
    const { item } = card({ name: 'Debit', type: 'Debit', limit: '5000' }, new Set(['limit']));
    expect(item.limit).toBe('');
  });
  it.each([
    [{ name: '' }, 'Give it a name.'],
    [{ name: 'x', last4: '12' }, 'exactly 4 numbers'],
    [{ name: 'x', dueDay: '40' }, '1 to 31'],
    [{ name: 'x', note: '4111 1111 1111 1111' }, 'full card or account number'],
  ])('rejects %o', (values, message) => {
    expect(card(values).error).toContain(message);
  });
  it('removes the sample flag when edited', () => {
    expect(buildItem(FIELDS.invest, { name: 'Fund' }, { kind: 'invest', id: 'y', sample: true }).item.sample).toBeUndefined();
  });
});

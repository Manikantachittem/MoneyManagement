import test from 'node:test';
import assert from 'node:assert/strict';
import { afterEdit, billMissing, billsToEnter, enterBill, needsBill } from '../src/bills.js';
import { dues, toRemind } from '../src/dues.js';
import { recordPayment } from '../src/pay.js';
import { buildMessage, testMessage } from './message.js';

const on = (y, m, d) => new Date(y, m - 1, d);
const card = { id: 'c1', kind: 'card', type: 'Credit', name: 'Visa', last4: '4821', balance: 500, minDue: 25, billDay: 23, billFor: '2026-11-23' };
const asks = (item, day) => billsToEnter([{ ...card, ...item }], day).length === 1;

test('asks on the billing date and the next two days only', () => {
  assert.deepEqual([22, 23, 24, 25, 26].map(d => asks({}, on(2026, 12, d))), [false, true, true, true, false]);
  assert.equal(billMissing(card, on(2027, 1, 10)), true); // the app keeps showing it
});

test('stops once the bill is entered, even with the same figures, and asks again next month', () => {
  const o = enterBill(card, 500, 25, on(2026, 12, 24));
  assert.equal(o.billFor, '2026-12-23');
  assert.equal(asks(o, on(2026, 12, 25)), false);
  assert.equal(asks(o, on(2027, 1, 23)), true);
});

test('marking a payment paid does not count as entering the bill', () => {
  assert.equal(asks(recordPayment(card, '2026-12', 25), on(2026, 12, 23)), true);
  assert.equal(asks(recordPayment(card, '2026-12', 500), on(2026, 12, 23)), true);
});

test('short months, and three days that run into the next month or year', () => {
  const end = { billDay: 31, billFor: '' };
  assert.deepEqual([27, 28].map(d => asks(end, on(2027, 2, d))), [false, true]);
  assert.deepEqual([1, 2, 3].map(d => asks(end, on(2027, 3, d))), [true, true, false]);
  assert.deepEqual([1, 2, 3].map(d => asks(end, on(2027, 1, d))), [true, true, false]);
  assert.equal(asks({ billDay: 31, billFor: '2027-02-28' }, on(2027, 3, 1)), false);
  assert.equal(asks({ billDay: 31, billFor: '2027-02-28' }, on(2027, 3, 31)), true);
  assert.equal(asks({ billDay: 29, billFor: '' }, on(2028, 2, 28)), false); // leap year
});

test('leaves out cards with no billing date, debit cards and sample data', () => {
  for (const o of [{ billDay: '' }, { billDay: undefined }, { type: 'Debit' }, { sample: true }, { kind: 'account' }]) assert.equal(asks(o, on(2026, 12, 23)), false);
});

test('saving the card form does not count as entering the bill', () => {
  assert.equal(afterEdit(card, { ...card, name: 'New name', billDay: 22 }, on(2026, 12, 23)).billFor, '2026-11-23');
});

test('a card with no balance asks for a bill, with or without a billing date', () => {
  const day = on(2026, 12, 23), added = { kind: 'card', type: 'Credit', name: 'New', billDay: '' };
  assert.equal(needsBill(afterEdit({ kind: 'card' }, added, day), day), true);
  assert.equal(needsBill(afterEdit({ kind: 'card' }, { ...added, billDay: 5 }, day), day), true);
  assert.equal(needsBill(enterBill(added, 0, 0, day), day), false);
  assert.equal(needsBill({ ...added, type: 'Debit' }, day), false);
});

test('adding a billing date to an older card asks only if a bill has just come out', () => {
  const old = { ...card, billDay: undefined, billFor: undefined }, add = d => afterEdit(old, { ...old, billDay: d }, on(2026, 12, 23));
  assert.equal(asks({ ...add(22) }, on(2026, 12, 23)), true);
  assert.equal(billMissing(add(5), on(2026, 12, 23)), false);
  assert.equal(asks(add(24), on(2026, 12, 24)), true);
});

test('puts payments and bills in one email, and links to each card', () => {
  const day = on(2026, 12, 23), url = 'https://x.web.app/', pay = { i: { ...card, dueDay: 24 }, d: on(2026, 12, 24), amt: 25 };
  const bills = billsToEnter([card, { ...card, id: 'c 2', name: '<i>Amex</i>', last4: '' }], day);
  const only = buildMessage([], day, 'USD', url, bills.slice(0, 1));
  assert.equal(only.subject, 'Enter your new Visa ··4821 bill');
  assert.ok(only.text.includes('https://x.web.app/#bill=c1'));
  assert.ok(!only.text.includes('due date'));
  const both = buildMessage([pay], day, 'USD', url, bills);
  assert.equal(both.subject, 'Visa ··4821 payment due tomorrow, and 2 new bills to enter');
  assert.equal(both.title, 'Visa ··4821 payment due tomorrow');
  assert.ok(both.html.includes('#bill=c%202') && !both.html.includes('<i>Amex'));
  assert.ok(testMessage(url, day).text.includes('#bill=example'));
});

test('a minimum entered as 0 means nothing is due on that bill, and only that bill', () => {
  for (const billDay of [23, '']) { // with and without a billing date
    const o = enterBill({ ...card, billDay, dueDay: 15 }, 500, 0, on(2026, 12, 23));
    const [x] = dues([o], on(2027, 1, 12));
    assert.deepEqual([x.none, x.amt, o.balance], [true, 0, 500]);
    assert.equal(toRemind([o], on(2027, 1, 12)).length, 0);
    const [next] = toRemind([o], on(2027, 2, 12)); // no newer bill, so the minimum isn't known
    assert.deepEqual([next.full, next.amt], [true, 500]);
  }
});

test('a 0 left by a payment, or a blank minimum, does not mean nothing is due', () => {
  const o = enterBill({ ...card, dueDay: 28 }, 500, 25, on(2026, 12, 23)), paid = recordPayment(o, '2026-12', 25);
  assert.equal(paid.minDue, 0);
  assert.equal(toRemind([paid], on(2026, 12, 26)).length, 0);
  assert.deepEqual(toRemind([paid], on(2027, 1, 25)).map(x => [x.full, x.amt]), [[true, 475]]);
  assert.equal(toRemind([{ ...card, dueDay: 28, minDue: '' }], on(2026, 12, 26))[0].amt, 500);
  // Paying some of a bill with no minimum, then entering a normal bill
  const zero = recordPayment(enterBill({ ...card, dueDay: 28 }, 500, 0, on(2026, 12, 23)), '2026-12', 100);
  assert.equal(dues([zero], on(2026, 12, 26))[0].amt, 100);
  assert.equal(toRemind([enterBill(zero, 450, 30, on(2027, 1, 23))], on(2027, 1, 25))[0].amt, 30);
});

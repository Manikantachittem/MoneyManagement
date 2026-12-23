import test from 'node:test';
import assert from 'node:assert/strict';
import { dues, toRemind } from '../src/dues.js';
import { leastAmount, recordPayment, suggest, undoPayment } from '../src/pay.js';

const card = { kind: 'card', type: 'Credit', name: 'Visa', balance: 500, minDue: 25, dueDay: 28 };
const loan = { kind: 'account', type: 'Loan', name: 'Car loan', balance: 6200, minDue: 310, dueDay: 28 };
const day = new Date(2026, 11, 25), next = new Date(2027, 0, 25), YM = '2026-12';
const pay = (i, paid, latest = {}) => recordPayment(i, YM, { paid, ...suggest(i, paid), ...latest });

test('takes the payment off the balance', () => {
  assert.deepEqual(suggest(card, 500), { balance: 0, minDue: 0 });
  assert.deepEqual(suggest(card, 100.1), { balance: 399.9, minDue: 0 });
  assert.deepEqual(suggest(card, 10), { balance: 490, minDue: 15 });
  assert.deepEqual(suggest(card, 900), { balance: 0, minDue: 0 });
  assert.deepEqual(suggest(loan, 310), { balance: 5890, minDue: 310 });
  assert.deepEqual(suggest({ ...loan, balance: '' }, 310), { balance: '', minDue: 310 });
});

test('uses the balance the person typed as it is', () => {
  const o = pay(card, 100, { balance: 450, minDue: 30 });
  assert.equal(o.balance, 450);
  assert.equal(o.minDue, 30);
});

test('a card paid in full shows as paid, then has nothing due next month', () => {
  const o = pay(card, 500);
  assert.equal(toRemind([o], day).length, 0);
  assert.equal(dues([o], day)[0].paid, true);
  assert.equal(dues([o], day)[0].amt, 500);
  assert.equal(dues([o], next).length, 0);
  assert.equal(toRemind([{ ...o, balance: 80 }], next).length, 1);
});

test('at least the minimum stops reminders, less does not', () => {
  assert.equal(toRemind([pay(card, 25)], day).length, 0);
  const less = pay(card, 10);
  assert.equal(toRemind([less], day)[0].amt, 15);
  assert.equal(toRemind([pay(less, 15)], day).length, 0);
  assert.equal(pay(card, 25).lastPay.paid, 25);
  assert.equal(pay({ ...card, balance: 20 }, 20).paidFor, YM); // cleared, though the minimum was 25
});

test('a card with no minimum counts any payment', () => {
  assert.equal(pay({ ...card, minDue: '' }, 5).paidFor, YM);
});

test('adds up part payments on a loan for that month only', () => {
  const one = pay(loan, 100);
  assert.equal(toRemind([one], day)[0].amt, 210);
  assert.equal(leastAmount(one, YM), 210);
  const two = pay(one, 210);
  assert.equal(two.balance, 5890);
  assert.equal(two.minDue, 310);
  assert.equal(two.lastPay.paid, 310);
  assert.equal(toRemind([two], day).length, 0);
  assert.equal(toRemind([two], next)[0].amt, 310);
});

test('a loan that has been paid off stops coming up', () => {
  const o = pay({ ...loan, balance: 200 }, 200);
  assert.equal(dues([o], day)[0].paid, true);
  assert.equal(dues([o], next).length, 0);
});

test('undo restores the old figures, unless they were edited since', () => {
  const o = pay(card, 100), u = undoPayment(o, YM);
  assert.equal(u.balance, 500);
  assert.equal(u.minDue, 25);
  assert.equal(toRemind([u], day).length, 1);
  assert.equal(undoPayment({ ...o, balance: 700 }, YM).balance, 700);
  assert.equal(undoPayment({ ...card, paidFor: YM }, YM).balance, 500); // marked paid before payments were recorded
});

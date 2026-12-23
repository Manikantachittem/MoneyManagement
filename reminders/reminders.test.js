import test from 'node:test';
import assert from 'node:assert/strict';
import { toRemind } from '../src/dues.js';
import { buildMessage, pushPayload } from './message.js';
import { isPushService, localNow } from './send.js';

const card = { kind: 'card', type: 'Credit', name: 'Visa', balance: 500, minDue: 25, dueDay: 28 };
const on = (y, m, d) => new Date(y, m - 1, d);
const due = (item, day) => toRemind([{ ...card, ...item }], day).length === 1;

test('reminds daily from 5 days before through the due date', () => {
  assert.equal(due({}, on(2026, 12, 22)), false);
  for (let d = 23; d <= 28; d++) assert.equal(due({}, on(2026, 12, d)), true, `Dec ${d}`);
  assert.equal(due({}, on(2026, 12, 29)), false);
});

test('stops once marked paid, and starts again the next month', () => {
  assert.equal(due({ paidFor: '2026-12' }, on(2026, 12, 25)), false);
  assert.equal(due({ paidFor: '2026-12' }, on(2027, 1, 25)), true);
});

test('handles a new year and short months', () => {
  assert.equal(due({ dueDay: 2 }, on(2026, 12, 28)), true);
  assert.equal(due({ dueDay: 2, paidFor: '2027-01' }, on(2026, 12, 28)), false);
  assert.equal(due({ dueDay: 31 }, on(2027, 2, 23)), true); // due Feb 28
});

test('leaves out debit cards, cleared cards, deposits and sample data', () => {
  const day = on(2026, 12, 27);
  assert.equal(due({ type: 'Debit' }, day), false);
  assert.equal(due({ balance: 0 }, day), false);
  assert.equal(due({ sample: true }, day), false);
  assert.equal(due({ kind: 'account', type: 'Fixed deposit', matures: '2026-12-28' }, day), false);
  assert.equal(due({ kind: 'account', type: 'Loan', balance: 0 }, day), true);
});

test('writes the message', () => {
  const day = on(2026, 12, 27);
  const one = buildMessage(toRemind([{ ...card, name: '<b>Visa</b>', last4: '4821' }], day), day, 'USD', 'https://x.web.app/');
  assert.equal(one.title, '<b>Visa</b> ··4821 payment due tomorrow');
  assert.equal(one.pushBody, '$25.00 minimum · Due Mon, Dec 28');
  assert.ok(!one.html.includes('<b>Visa</b> ··'));
  const two = buildMessage(toRemind([card, { kind: 'account', type: 'Loan', name: 'Car loan', minDue: 310, dueDay: 27 }], day), day, 'USD', 'https://x.web.app/');
  assert.equal(two.title, '2 payments coming up, first due today');
  assert.equal(two.pushBody, 'Car loan: $310.00, today\nVisa: $25.00 minimum, tomorrow');
  assert.equal(JSON.parse(pushPayload(two, 'https://x.web.app/')).notification.navigate, 'https://x.web.app/');
});

test('uses the local date and falls back when the time zone is wrong', () => {
  const now = new Date('2026-12-28T03:00:00Z');
  assert.deepEqual(localNow('America/Chicago', now), { today: on(2026, 12, 27), hour: 21 });
  assert.deepEqual(localNow('Asia/Kolkata', now), { today: on(2026, 12, 28), hour: 8 });
  assert.equal(localNow('Nowhere/Bad', now).hour, 21);
});

test('only calls real push services', () => {
  assert.ok(isPushService('https://web.push.apple.com/abc'));
  assert.ok(isPushService('https://fcm.googleapis.com/fcm/send/abc'));
  assert.ok(!isPushService('https://push.apple.com.evil.test/abc'));
  assert.ok(!isPushService('http://web.push.apple.com/abc'));
  assert.ok(!isPushService('https://169.254.169.254/'));
});

test('keeps long names inside the push size limit', () => {
  const day = on(2026, 12, 27), many = Array.from({ length: 50 }, () => ({ ...card, name: '長'.repeat(500) }));
  const msg = buildMessage(toRemind(many, day), day, 'USD', 'https://x.web.app/');
  assert.ok(Buffer.byteLength(pushPayload(msg, 'https://x.web.app/')) < 3500);
  assert.ok(msg.text.includes('https://x.web.app/#reminders'));
});

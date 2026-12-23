import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMail, newItem, plain, readAll, readMail, sender, suggest } from '../src/statements.js';
import { billMissing, needsBill } from '../src/bills.js';
import { dues, toRemind } from '../src/dues.js';

// Every name, number and amount here is made up.
const on = (y, m, d) => new Date(y, m - 1, d);
const today = on(2026, 12, 23);
let count = 0;
const b64 = s => Buffer.from(s).toString('base64url');
function mail(domain, subject, html, { date = on(2026, 12, 19), auth, text, file } = {}) {
  const parts = [text && { mimeType: 'text/plain', body: { data: b64(text) } }, html && { mimeType: 'text/html', body: { data: b64(html) } }, file && { mimeType: 'application/pdf', filename: file, body: { attachmentId: 'x' } }];
  return { id: 'm' + ++count, internalDate: String(+date + 36e6), payload: { mimeType: 'multipart/mixed', parts: parts.filter(Boolean), headers: [
    { name: 'From', value: `"Bank" <no.reply@${domain}>` }, { name: 'Subject', value: subject },
    { name: 'Authentication-Results', value: auth ?? `mx.google.com;\r\n dkim=pass header.i=@${domain};\r\n dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=${domain}` }] } };
}
const table = (last4, due, min, bal) => `<style>.a{x:"$9.00"}</style><td>Account</td><td>Credit Card (...${last4})</td><td>Due date</td><td><a>${due}</a></td><td>Minimum payment due</td><td>$${min}</td><td>Statement balance</td><td>$${bal}</td>`;
const chase = (o, min = '35.00', bal = '1234.56') => mail('chase.com', 'Your credit card statement is available', table('1111', '01/15/2027', min, bal), o);
const discover = o => mail('services.discover.com', 'You have a new statement online', '', { text: 'Account ending in  2222\nStatement Date: December 04, 2026\n\nStatement Balance: $2,080.10\n\nYour minimum payment of $41.00 is due on January 01, 2027.\n', date: on(2026, 12, 5), ...o });
const zolve = () => mail('zolve.com', 'Your Zolve Credit Card Statement for December 2026 is here!', 'Your statement for the credit card ending in 3333, covering transactions from 11/18/2026 to 12/17/2026, is now available <b>Total Due</b><p>$0.00</p><b>Minimum Due</b> <p>$0.00</p><b>Due Date</b><p>01/14/2027</p>', { date: on(2026, 12, 20) });
const alert = (v, date) => mail('chase.com', 'Your account’s available balance is below your $50.00 limit', `<h1>available balance is below your $50.00 limit</h1>Account ending in <b>(&hellip;4444)</b> Available balance <b>$${v}</b>`, { date });
const visa = { id: 'c1', kind: 'card', type: 'Credit', name: 'Visa', last4: '1111', balance: 500, minDue: 25 };

test('reads the amounts, dates and last 4 digits from three kinds of statement', () => {
  const pick = ({ bank, last4, balance, minDue, due, closed }) => [bank, last4, balance, minDue, due, closed];
  assert.deepEqual(pick(readMail(chase())), ['Chase', '1111', 1234.56, 35, '2027-01-15', '']);
  assert.deepEqual(pick(readMail(discover())), ['Discover', '2222', 2080.1, 41, '2027-01-01', '2026-12-04']);
  assert.deepEqual(pick(readMail(zolve())), ['Zolve', '3333', 0, 0, '2027-01-14', '2026-12-17']);
  const a = readMail(alert('43.20', on(2026, 12, 17)));
  assert.deepEqual([a.kind, a.last4, a.balance, a.date], ['account', '4444', 43.2, '2026-12-17']);
});

test('trusts only what Gmail says really came from the bank', () => {
  assert.equal(sender(chase()), 'Chase');
  for (const auth of ['', 'mx.google.com; dmarc=fail header.from=chase.com', 'mx.google.com; dmarc=pass header.from=evil.com', 'evil.com; dmarc=pass header.from=chase.com', 'mx.google.com; spf=pass smtp.mailfrom=x; dmarc=fail (p=NONE) header.from=chase.com; x=dmarc=pass'])
    assert.equal(readMail(chase({ auth })).unread, 'unproven', auth);
  const twice = chase({ auth: 'mx.google.com; dmarc=fail header.from=chase.com' });
  twice.payload.headers.push({ name: 'Authentication-Results', value: 'mx.google.com; dmarc=pass header.from=chase.com' });
  assert.equal(sender(twice), '');
  for (const d of ['notchase.com', 'chase.com.evil.com']) assert.equal(sender(mail(d, 'Your statement', 'x')), '');
});

test('says when a statement has no usable amounts instead of guessing', () => {
  const unread = m => readMail(m).unread;
  assert.equal(unread(mail('info6.citi.com', 'Your statement is now available online', 'Account ending in 5555. Your statement ending on Dec 16, 2026')), 'link');
  assert.equal(unread(mail('alerts.sbi.bank.in', 'E-account statement', '', { text: 'Attached.', file: 'a.pdf' })), 'attachment');
  assert.equal(unread(chase({}, '35.00', '20.00')), 'link'); // minimum above the balance
  assert.equal(unread(mail('chase.com', 'Your statement', table('1111', '01/15/2027', '35.00', '900.00') + 'New balance $950.00')), 'link'); // two different balances
  assert.equal(unread(mail('chase.com', 'Your statement', table('1111', '01/15/2027', '35.00', '900.00') + 'autopay from account ending in 9999')), 'link'); // two accounts
  assert.equal(readMail(mail('chase.com', 'Your payment was received', 'x')), null);
});

test('HTML becomes plain words, without styles or hidden characters', () => {
  assert.equal(plain('<style>$1</style><b>Total&nbsp;Due</b><!-- $2 --><td>$&#53;.00\u200b</td>'), 'Total Due $5.00');
});

test('keeps the newest email for each card, and drops a bill older than a statement it could not read', () => {
  const all = readAll([alert('10.00', on(2026, 12, 13)), alert('43.20', on(2026, 12, 17)), chase(), chase({ date: on(2026, 11, 19) }, '30.00', '900.00')]);
  assert.deepEqual(all.found.map(x => x.balance).sort(), [1234.56, 43.2]);
  const newer = mail('chase.com', 'Your statement', 'Account ending in 1111 is ready', { date: on(2026, 12, 21) });
  assert.deepEqual(readAll([chase(), newer]).found, []);
});

test('saving goes through the bill form\'s path, so bill and payment reminders follow it', () => {
  const x = readMail(chase()), card = { ...visa, billDay: 20, billFor: '2026-11-20', dueDay: 12 };
  assert.equal(suggest([card], x, today).to, 'c1');
  const o = applyMail(card, x, today);
  assert.deepEqual([o.balance, o.minDue, o.dueDay, o.billFor], [1234.56, 35, 15, '2026-12-20']); // the email came a day before the billing date
  assert.equal(billMissing(o, today), false);
  assert.equal(billMissing(o, on(2027, 1, 20)), true);
  assert.equal(toRemind([o], on(2027, 1, 12))[0].amt, 35);
  assert.equal(suggest([o], x, today).why, 'done');
});

test('an older bill never counts as the new one, or replaces it', () => {
  const x = readMail(discover()), card = { ...visa, last4: '2222', billDay: 4, billFor: '2026-11-04' }, late = on(2027, 1, 6);
  const o = applyMail(card, x, late);
  assert.equal(o.billFor, '2026-12-04');
  assert.equal(billMissing(o, late), true);
  assert.equal(suggest([{ ...card, billFor: '2027-01-04' }], x, late).why, 'done');
});

test('does not suggest overwriting a balance that may be newer', () => {
  const x = readMail(chase());
  assert.equal(suggest([{ ...visa, paidFor: '2027-01' }], x, today).why, 'paid');
  const acc = { id: 'a1', kind: 'account', type: 'Checking / current', name: 'Bills', last4: '4444', balance: 90 }, a = readMail(alert('43.20', on(2026, 12, 17)));
  assert.equal(suggest([acc], a, today).why, 'older');
  assert.equal(suggest([{ ...acc, balance: '' }], a, today).to, 'a1');
  assert.equal(suggest([applyMail(acc, a, today)], a, today).why, 'done');
});

test('finds the right card, or asks', () => {
  const x = readMail(chase()), to = items => suggest(items, x, today).to;
  assert.equal(to([]), 'new');
  assert.equal(to([{ ...visa, type: 'Debit' }, { ...visa, sample: true }]), 'new');
  assert.equal(to([{ ...visa, last4: '', issuer: 'chase' }]), 'c1');
  assert.equal(to([{ ...visa, last4: '' }]), 'new');
  assert.equal(to([visa, { ...visa, id: 'c2' }]), '');
  assert.equal(to([visa, { ...visa, id: 'c2', issuer: 'Chase' }]), 'c2');
});

test('a new card gets its bill, dates and digits, and a 0 minimum stops reminders', () => {
  const x = readMail(zolve()), o = applyMail(newItem(x, 'n1'), x, today);
  assert.deepEqual([o.last4, o.issuer, o.billDay, o.dueDay, o.balance, o.billFor], ['3333', 'Zolve', 17, 14, 0, '2026-12-17']);
  assert.equal(needsBill(o, today), false);
  assert.equal(dues([o], today).length, 0);
});

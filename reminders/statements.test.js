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
  assert.equal(readMail(mail('chase.com', 'Your latest statement is now available', 'Review your latest deposit statement Account (...4444)')).bare, undefined);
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
  const all = readAll([alert('10.00', on(2026, 12, 13)), alert('43.20', on(2026, 12, 17)), chase(), chase({ date: on(2026, 11, 19) }, '30.00', '900.00')], today);
  assert.deepEqual(all.found.map(x => x.balance).sort(), [1234.56, 43.2]);
  const newer = mail('chase.com', 'Your statement', 'Account ending in 1111 is ready', { date: on(2026, 12, 21) });
  assert.deepEqual(readAll([chase(), newer], today).found, []);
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

const amex = (subject, html, o, box = 'welcome') => mail(box + '.americanexpress.com', subject, html, { date: on(2026, 12, 18), ...o });
const autopay = o => amex('Your AutoPay Reminder', '<b>SAM LEE</b> Account ending: 28765 Payment amount: $40.00 Will process on: Thursday, December 24, 2026', o);
const raised = (o, v = '9,000.00') => amex('Good news – your Credit Limit has been increased', `Account Ending: 728765 increase (Ref: 20260000000000USD) <b>New Credit Limit:</b> <td>$${v}</td> can be used for Cash Advance is $5,000.00`, o);

test('offers a card that service emails show, with its limit but no amounts', () => {
  const { found, cards } = readAll([autopay(), raised({ date: on(2026, 12, 12) }), raised({ date: on(2026, 9, 3) }, '7,000.00')], today);
  assert.equal(found.length, 0);
  assert.equal(cards.length, 1);
  const [x] = cards;
  assert.deepEqual([x.bank, x.last4, x.limit, x.limitDate, x.balance, x.minDue], ['American Express', '8765', 9000, '2026-12-12', undefined, undefined]);
  assert.equal(suggest([], x, today).to, 'new');
  const o = applyMail(newItem(x, 'n1'), x, today);
  assert.deepEqual([o.last4, o.network, o.limit, o.balance, o.dueDay], ['8765', 'Amex', 9000, undefined, '']);
  assert.equal(needsBill(o, today), true);
});

test('offers, old emails and unproven emails never add a card', () => {
  const none = (...m) => assert.deepEqual(readAll(m, today).cards, []);
  none(amex('Your credit limit has been increased', 'Account ending: 28765', {}, 'member'));
  none(amex('You are pre-approved for the Gold Card', 'Account ending: 28765'));
  none(amex('Your Amex Offer expires soon', 'Account ending 28765', {}, 'email'));
  none(raised({ date: on(2026, 9, 3) }));
  none(autopay({ auth: 'mx.google.com; dmarc=fail header.from=welcome.americanexpress.com' }));
  none(mail('chase.com', 'Your credit card payment is scheduled', 'Pay from account ending in 4444 to credit card (...1111)')); // two accounts
});

test('a statement without amounts still offers its card, and a readable bill replaces it', () => {
  const citi = mail('info6.citi.com', 'Your statement is now available online', 'Mastercard statement. Account ending in 5555. Your statement ending on Dec 16, 2026');
  const [x] = readAll([citi], today).cards;
  assert.equal(applyMail(newItem(x, 'n1'), x, today).billDay, 16);
  const up = mail('mcmap.chase.com', "Great news, we've increased your credit limit to $4,200", 'For your Chase card ending in 1111 your credit limit has increased from $3,000 to $4,200', { date: on(2026, 10, 29) });
  const paid = mail('chase.com', 'Your credit card payment is scheduled', 'Thank you for scheduling your credit card payment Visa(...1111) Amount $100.00', { date: on(2026, 12, 22) });
  const all = readAll([chase(), up, paid], today);
  assert.deepEqual([all.found.length, all.found[0].limit, all.cards.length], [1, 4200, 0]);
});

test('adds only a missing credit limit to a card that is already filled in', () => {
  const [x] = readAll([autopay(), raised()], today).cards, card = { ...visa, last4: '8765', network: 'Amex' };
  const s = suggest([card], x, today);
  assert.deepEqual([s.to, s.only], ['c1', true]);
  assert.deepEqual(applyMail(card, x, today, true), { ...card, limit: 9000 });
  assert.deepEqual([suggest([{ ...card, limit: 100 }], x, today).to, suggest([{ ...card, limit: 100 }], x, today).why], ['', 'have']);
});

test('Apple Card, which names no digits, is matched by its name', () => {
  const [x] = readAll([mail('post.applecard.apple', 'Your Apple Card statement is ready', 'View your balance in Wallet')], today).cards;
  assert.equal(suggest([visa], x, today).to, 'new');
  assert.equal(suggest([{ ...visa, name: 'My Apple Card' }], x, today).why, 'have');
});

test('any bank email that names a credit card the person has offers that card', () => {
  const four = (...a) => readAll([mail(...a)], today).cards.map(x => x.bank + x.last4);
  assert.deepEqual(four('info6.citi.com', "Sam, you're approved for a Citi credit card", 'Cardmember since 2026 Account ending in 5555 Welcome'), ['Citi5555']);
  assert.deepEqual(four('services.discover.com', 'New credit inquiry alert', 'Account Center - Last 4 #: 2222 There is a new credit inquiry'), ['Discover2222']);
  assert.deepEqual(four('chase.com', 'Your $12.00 transaction with SHOP', 'Account Sample Visa (...1111) Date Amount $12.00'), ['Chase1111']);
  assert.deepEqual(four('post.applecard.apple', 'Your payment has been received', "Apple Card Customer: Sam Lee We've received a payment of $20.00"), ['Apple Card']);
});

test('debit cards, bank accounts, other numbers, offers and closed cards are not offered', () => {
  const none = (...a) => assert.deepEqual(readAll([mail(...a)], today).cards, [], a[1]);
  none('chase.com', "Here's your atm receipt", 'Withdraw from Checking account ending in 4444 $20.00');
  none('chase.com', 'Your $12.00 debit card transaction with SHOP', 'Visa account ending in (...4444)');
  none('chase.com', 'Your 2026 recap for your College Checking account ending in 4444', 'See our credit card choices');
  none('chase.com', 'Security alert', 'Your account ending in 4444 was used to sign in.' + ' More words here.'.repeat(20) + ' Get a credit card');
  none('mcmap.chase.com', 'A card made for you', 'New Visa credit card. For your account(s) ending in: 4444. This promotional email was sent to you');
  none('chase.com', 'Your account has been closed', 'Your credit card ending in 1111 is closed');
  none('thankyou.citi.com', 'Welcome to ThankYou Rewards', 'Cardmember, ThankYou Member ID ending in: 6666');
  none('welcome.americanexpress.com', 'Transfer started', 'To your savings account ending in 6666');
  none('paypal.com', 'Receipt for your payment', 'Paid with Visa credit card ending in 6666');
});

test('an unreadable statement is not listed again next to its card', () => {
  const all = readAll([mail('info6.citi.com', 'Your statement is now available online', 'Account ending in 5555'), mail('info6.citi.com', 'Your card is almost there', 'Cardmember since 2026 Account ending in 5555')], today);
  assert.deepEqual([all.cards.length, all.cards[0].unread, all.unread.length], [1, 'link', 0]);
});

const only = (...mails) => { const { found, cards } = readAll(mails, today); assert.equal(found.length + cards.length, 1); return [...found, ...cards][0] };
const kind = (...mails) => { const x = only(...mails); return [x.product, x.network] };
const paying = name => mail('chase.com', 'Your credit card payment is scheduled', `Thank you for scheduling your credit card payment Account ${name}(...1111) Amount $20.00`);

test('reads the card name and network that an email ties to the card', () => {
  assert.deepEqual(kind(paying('Chase Freedom Unlimited Visa')), ['Freedom Unlimited', 'Visa']);
  assert.deepEqual(kind(chase(), paying('Chase Freedom Unlimited Visa')), ['Freedom Unlimited', 'Visa']); // the bill itself doesn't say
  assert.deepEqual(kind(mail('info6.citi.com', 'Your statement is now available online', 'Access your Citi <sup>®</sup> Double Cash Mastercard <sup>®</sup> statement. Cardmember since 2026 Account ending in 5555')), ['Double Cash', 'Mastercard']);
  assert.deepEqual(kind(mail('discover.com', 'About your payments', 'This message is about your Discover it card account ending in 2222.')), ['Discover it', 'Discover']);
  assert.deepEqual(kind(mail('post.applecard.apple', 'Your payment has been received', 'Apple Card Customer: Sam')), ['', 'Mastercard']);
  const x = only(chase(), paying('Chase Freedom Unlimited Visa')), o = applyMail(newItem(x, 'n1'), x, today);
  assert.deepEqual([o.name, o.network, o.type], ['Chase Freedom Unlimited', 'Visa', 'Credit']);
});

test('the sender name counts only when it names a card', () => {
  const from = name => { const m = mail('info6.citi.com', 'Your card is almost there', 'Cardmember since 2026 Account ending in 5555'); m.payload.headers.find(h => h.name === 'From').value = `${name} <a@info6.citi.com>`; return kind(m) };
  assert.deepEqual(from('"Citi® Double Cash Card"'), ['Double Cash', '']);
  assert.deepEqual(from('Citi Double Cash news'), ['', '']);
});

test('leaves the name and network blank when they are unclear or belong to another card', () => {
  assert.deepEqual(kind(paying('Chase Credit Card')), ['', '']);
  assert.deepEqual(kind(chase(), paying('Chase Freedom Unlimited Visa'), paying('Chase Sapphire Preferred Visa')), ['', 'Visa']);
  const ad = mail('chase.com', 'Your credit card payment is scheduled', 'Account Chase Credit Card (...1111) Amount $20.00 Have you seen the Sapphire Reserve? Visa and Mastercard are trademarks of their owners.');
  assert.deepEqual(kind(ad), ['', '']);
  assert.equal(newItem(only(ad), 'n1').name, 'Chase card');
  assert.equal(newItem(only(ad), 'n1').network, 'Other');
});

test('a saved card keeps its name and gets only a missing network', () => {
  const x = only(paying('Chase Freedom Unlimited Visa')), saved = { ...visa, name: 'Mine', last4: '1111', limit: 100, network: 'Other' };
  assert.deepEqual([suggest([saved], x, today).to, suggest([saved], x, today).only], ['c1', true]);
  assert.deepEqual(applyMail(saved, x, today, true), { ...saved, network: 'Visa' });
  assert.equal(suggest([{ ...saved, network: 'Mastercard' }], x, today).to, '');
});

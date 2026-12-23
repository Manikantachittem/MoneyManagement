// Turns the payments that are due soon into the words for the email and the phone notification.
import { daysTo, isCredit, n } from '../src/dues.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cut = (v, max) => v.length > max ? v.slice(0, max - 1) + '…' : v;
const oneLine = v => cut(String(v ?? '').replace(/\s+/g, ' ').trim(), 60);

function money(value, currency) {
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value); } catch { return value.toFixed(2); }
}
const dateText = d => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const whenText = left => left === 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`;

const nameOf = i => oneLine(i.name) + (i.last4 ? ` ··${oneLine(i.last4)}` : '');

function line(x, today, currency) {
  const name = nameOf(x.i);
  const amount = !x.amt ? '' : money(x.amt, currency) + (isCredit(x.i) ? (n(x.i.minDue) ? ' minimum' : ' owed') : '');
  return { name, amount, when: whenText(daysTo(x.d, today)), date: dateText(x.d) };
}

// `payments` comes from toRemind(), sorted with the soonest first, and `bills` from billsToEnter().
// The phone notification (title and pushBody) is only about payments. The email covers both.
export function buildMessage(payments, today, currency, url, bills = []) {
  const lines = payments.map(x => line(x, today, currency));
  const cards = bills.map(({ i, d }) => ({ name: nameOf(i), date: dateText(d), link: `${url}#bill=${encodeURIComponent(i.id)}` }));
  const title = !lines.length ? '' : lines.length === 1
    ? `${lines[0].name} payment due ${lines[0].when}`
    : `${lines.length} payments coming up, first due ${lines[0].when}`;
  const pushBody = lines.length === 1
    ? [lines[0].amount, `Due ${lines[0].date}`].filter(Boolean).join(' · ')
    : lines.map(l => `${l.name}: ${[l.amount, l.when].filter(Boolean).join(', ')}`).join('\n');
  const billTitle = cards.length === 1 ? `Enter your new ${cards[0].name} bill` : `Enter ${cards.length} new card bills`;
  const subject = !lines.length ? billTitle : !cards.length ? title : `${title}, and ${cards.length === 1 ? 'a new bill' : `${cards.length} new bills`} to enter`;

  const payFoot = 'You get payment reminders every day from 5 days before a due date, through the due date. Open My money and tap Mark paid to stop them sooner.';
  const billFoot = 'You get bill reminders on the billing date and the next two days, until you enter the balance and minimum due.';
  const foot = [lines.length && payFoot, cards.length && billFoot].filter(Boolean);
  const off = `${url}#reminders`;

  const text = [
    lines.map(l => `- ${l.name}: ${[l.amount, `due ${l.when} (${l.date})`].filter(Boolean).join(', ')}`).join('\n'),
    cards.length && `New card bills. Enter the balance and minimum due:\n${cards.map(c => `- ${c.name}, bill of ${c.date}: ${c.link}`).join('\n')}`,
    `Open My money: ${url}`, ...foot, `Turn off these emails: ${off}`
  ].filter(Boolean).join('\n\n');

  const heading = words => `<h2 style="font-size:20px;margin:0 0 12px">${esc(words)}</h2>`;
  const button = (words, link, pad) => `<a href="${esc(link)}" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;padding:${pad};border-radius:10px;font-weight:600">${words}</a>`;
  const table = rows => `<table role="presentation" width="100%" style="border-collapse:collapse;margin:0 0 24px">${rows.map(([name, sub, right]) => `
<tr><td style="padding:12px 0;border-top:1px solid #e2e8f0"><b>${esc(name)}</b><br><span style="color:#475569">${esc(sub)}</span></td>
<td align="right" style="padding:12px 0;border-top:1px solid #e2e8f0;white-space:nowrap">${right}</td></tr>`).join('')}
</table>`;
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;padding:16px;color:#0f172a">
${lines.length ? heading(title) + table(lines.map(l => [l.name, `Due ${l.when}, ${l.date}`, `<b>${esc(l.amount)}</b>`])) : ''}
${cards.length ? heading(billTitle) + '<p style="margin:0 0 12px">A new bill is out. Add its balance and minimum due so your payment reminders are right.</p>'
    + table(cards.map(c => [c.name, `Bill of ${c.date}`, button('Enter bill', c.link, '8px 14px')])) : ''}
${lines.length ? `<p style="margin:0 0 20px">${button('Open My money', url, '12px 18px')}</p>` : ''}
${foot.map(f => `<p style="font-size:13px;color:#64748b">${esc(f)}</p>`).join('')}
<p style="font-size:13px"><a href="${esc(off)}" style="color:#64748b">Turn off these emails</a></p></div>`;
  return { title, subject, pushBody: cut(pushBody, 600), text, html }; // a push message can hold about 4,000 bytes
}

// Shows both kinds of reminder with made-up cards, so a test never puts real figures in an email.
export function testMessage(url, today) {
  const day = k => new Date(today.getFullYear(), today.getMonth(), today.getDate() + k);
  const sample = buildMessage(
    [{ i: { kind: 'card', name: 'Example card', last4: '1234', minDue: 35 }, d: day(2), amt: 35 }], today, 'USD', url,
    [{ i: { id: 'example', name: 'Example card', last4: '1234' }, d: today }]);
  const note = 'This is a test with a made-up card. Real reminders look like this.';
  return {
    title: 'My money reminders work', subject: 'My money reminders work',
    pushBody: 'Test message. Payment reminders will arrive like this.',
    text: `${note}\n\n${sample.text}`, html: `<p style="max-width:520px;margin:0 auto;padding:16px 16px 0"><b>${note}</b></p>${sample.html}`
  };
}

// Older phones run the app's own code to show this (public/sw.js); newer iPhones can also show it directly.
export const pushPayload = (msg, url) => JSON.stringify({ web_push: 8030, notification: { title: msg.title, body: msg.pushBody, navigate: url, tag: 'payments' } });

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

function line(x, today, currency) {
  const name = oneLine(x.i.name) + (x.i.last4 ? ` ··${oneLine(x.i.last4)}` : '');
  const amount = !x.amt ? '' : money(x.amt, currency) + (isCredit(x.i) ? (n(x.i.minDue) ? ' minimum' : ' owed') : '');
  return { name, amount, when: whenText(daysTo(x.d, today)), date: dateText(x.d) };
}

// `payments` comes from toRemind() and is sorted with the soonest first.
export function buildMessage(payments, today, currency, url) {
  const lines = payments.map(x => line(x, today, currency));
  const title = lines.length === 1
    ? `${lines[0].name} payment due ${lines[0].when}`
    : `${lines.length} payments coming up, first due ${lines[0].when}`;
  const pushBody = lines.length === 1
    ? [lines[0].amount, `Due ${lines[0].date}`].filter(Boolean).join(' · ')
    : lines.map(l => `${l.name}: ${[l.amount, l.when].filter(Boolean).join(', ')}`).join('\n');
  const foot = 'You get this every day from 5 days before a due date, through the due date. Open My money and tap Mark paid to stop it sooner.';
  const off = `${url}#reminders`;
  const text = lines.map(l => `- ${l.name}: ${[l.amount, `due ${l.when} (${l.date})`].filter(Boolean).join(', ')}`).join('\n')
    + `\n\nOpen My money: ${url}\n\n${foot}\n\nTurn off these emails: ${off}`;
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;padding:16px;color:#0f172a">
<h2 style="font-size:20px;margin:0 0 12px">${esc(title)}</h2>
<table role="presentation" width="100%" style="border-collapse:collapse">${lines.map(l => `
<tr><td style="padding:12px 0;border-top:1px solid #e2e8f0"><b>${esc(l.name)}</b><br><span style="color:#475569">Due ${esc(l.when)}, ${esc(l.date)}</span></td>
<td align="right" style="padding:12px 0;border-top:1px solid #e2e8f0;white-space:nowrap"><b>${esc(l.amount)}</b></td></tr>`).join('')}
</table>
<p style="margin:20px 0"><a href="${esc(url)}" style="background:#4f46e5;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600">Open My money</a></p>
<p style="font-size:13px;color:#64748b">${esc(foot)}</p>
<p style="font-size:13px"><a href="${esc(off)}" style="color:#64748b">Turn off these emails</a></p></div>`;
  return { title, pushBody: cut(pushBody, 600), text, html }; // a push message can hold about 4,000 bytes
}

export const testMessage = url => ({
  title: 'My money reminders work',
  pushBody: 'Test message. Payment reminders will arrive like this.',
  text: `This is a test. Payment reminders will arrive like this.\n\nOpen My money: ${url}`,
  html: `<p>This is a test. Payment reminders will arrive like this.</p><p><a href="${esc(url)}">Open My money</a></p>`
});

// Older phones run the app's own code to show this (public/sw.js); newer iPhones can also show it directly.
export const pushPayload = (msg, url) => JSON.stringify({ web_push: 8030, notification: { title: msg.title, body: msg.pushBody, navigate: url, tag: 'payments' } });

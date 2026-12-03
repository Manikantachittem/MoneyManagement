import { num } from '../lib/format.js';

const DISPOSABLE = ['mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'yopmail.com', 'trashmail.com', 'sharklasers.com', 'getnada.com', 'dispostable.com', 'maildrop.cc', 'throwawaymail.com', 'fakeinbox.com', 'mintemail.com', 'mohmal.com', 'emailondeck.com', 'tempail.com', 'discard.email'];
const TYPOS = { 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'yahoo.con': 'yahoo.com', 'yaho.com': 'yahoo.com', 'hotmial.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'outlook.con': 'outlook.com', 'outlok.com': 'outlook.com', 'iclod.com': 'icloud.com' };
const RESERVED = /(^|\.)(example\.(com|org|net)|test|invalid|localhost|local)$/;
const EMAIL = /^[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})$/;

/** Returns a message explaining what is wrong with a sign-up email, or '' if it looks fine. */
export function emailProblem(email) {
  const m = EMAIL.exec(email);
  if (!m || email.includes('..') || /^\.|\.@/.test(email) || email.length > 254) return "That doesn't look like a real email address. Check it and try again.";
  const domain = m[1].toLowerCase();
  if (domain.split('.').some((part) => part.startsWith('-') || part.endsWith('-'))) return "That email's domain doesn't look right.";
  if (TYPOS[domain]) return 'Did you mean ' + email.split('@')[0] + '@' + TYPOS[domain] + '?';
  if (RESERVED.test(domain)) return 'Use your real email address. Test addresses are not accepted.';
  if (DISPOSABLE.includes(domain)) return 'Disposable email addresses are not accepted. Use your own email.';
  return '';
}

/** Looks like a full card or account number (9 or more digits, spaces or dashes allowed). */
export const looksLikeFullNumber = (text) => /(\d[ -]?){9,}/.test(text);

/**
 * Turn raw form values into an item and check it.
 * `values` maps field keys to strings; `hidden` is a Set of keys whose fields are hidden.
 * Returns { item } or { error }.
 */
export function buildItem(fields, values, base, hidden = new Set()) {
  const item = { ...base };
  for (const f of fields) {
    let v = String(values[f.k] ?? '').trim();
    if (hidden.has(f.k)) v = '';
    if (['money', 'num', 'day'].includes(f.t)) v = v === '' ? '' : num(v);
    item[f.k] = v;
  }
  if (!item.name) return { error: 'Give it a name.' };
  if (item.last4 && !/^\d{4}$/.test(item.last4)) return { error: 'Last 4 digits should be exactly 4 numbers.' };
  if (item.dueDay !== '' && item.dueDay !== undefined && (item.dueDay < 1 || item.dueDay > 31 || item.dueDay % 1)) return { error: 'Due day should be a whole number from 1 to 31.' };
  for (const f of fields) {
    if (typeof item[f.k] === 'string' && looksLikeFullNumber(item[f.k])) return { error: 'That looks like a full card or account number. Keep only the last 4 digits.' };
  }
  delete item.sample;
  return { item };
}

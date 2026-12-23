// The daily reminder job. GitHub Actions runs it (.github/workflows/reminders.yml).
// It reads each person's payments from Firestore and sends one email and one phone notification a day while something is due soon.
//
// This repository is public, and so are the logs of its jobs: never print names, amounts, emails or addresses here. Counts only.
import { FieldPath, FieldValue, Firestore } from '@google-cloud/firestore';
import { JWT } from 'google-auth-library';
import nodemailer from 'nodemailer';
import * as webpush from 'web-push';
import { billsToEnter } from '../src/bills.js';
import { toRemind, ymd } from '../src/dues.js';
import { buildMessage, pushPayload, testMessage } from './message.js';

const FROM_HOUR = 8, TO_HOUR = 21; // local time, so a late run never wakes anyone
// A personal Gmail account can send about 500 emails in 24 hours and is locked for up to a day after that.
// Two of these days can fall within 24 hours, so this is just under half.
const MAX_EMAILS_A_DAY = 240;
const DEFAULT_TZ = 'America/Chicago';
// The push address comes from the browser, so only ever call the real push services.
const PUSH_HOSTS = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;

export const isPushService = endpoint => {
  try { const u = new URL(endpoint); return u.protocol === 'https:' && PUSH_HOSTS.test(u.hostname); } catch { return false; }
};

// The date and hour on the person's own clock.
export function localNow(tz, now = new Date()) {
  let parts;
  const read = zone => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23' })
    .formatToParts(now).map(p => [p.type, Number(p.value)]));
  try { parts = read(tz || DEFAULT_TZ); } catch { parts = read(DEFAULT_TZ); }
  return { today: new Date(parts.year, parts.month - 1, parts.day), hour: parts.hour };
}

// The key pair that identifies this app to Apple and Google. Made once and kept in Firestore:
// the private half where only this job can read it, the public half where the app can.
async function pushKeys(db) {
  const secret = db.doc('server/push'), shared = db.doc('config/push');
  return db.runTransaction(async tx => {
    const saved = await tx.get(secret);
    const keys = saved.exists ? saved.data() : webpush.generateVAPIDKeys();
    if (!saved.exists) tx.set(secret, { publicKey: keys.publicKey, privateKey: keys.privateKey });
    tx.set(shared, { publicKey: keys.publicKey });
    return keys;
  });
}

// Everyone registered in Firebase Authentication. Needs the "Firebase Authentication Viewer" role.
export async function registeredUsers(getPage) {
  const users = [];
  let pageToken;
  do {
    const page = await getPage(pageToken);
    users.push(...(page.users || []));
    pageToken = page.users?.length ? page.nextPageToken : undefined;
  } while (pageToken);
  return users;
}

// The app saves where to send reminders when someone signs in. People who registered before it did that have nothing saved,
// so add them here, as long as their email is confirmed and they have saved payments. They get the default time zone until they sign in.
async function addRegistered(db, users, known) {
  const missing = users.filter(u => u.email && u.emailVerified && !u.disabled && !known.has(u.localId));
  let added = 0;
  for (let i = 0; i < missing.length; i += 100) {
    const group = missing.slice(i, i + 100);
    const vaults = await db.getAll(...group.map(u => db.doc(`vaults/${u.localId}`)), { fieldMask: ['currency'] });
    for (const [n, vault] of vaults.entries()) {
      if (!vault.exists) continue;
      // create() refuses if the person signed in a moment ago, so their own choice always wins.
      try { await db.doc(`reminders/${group[n].localId}`).create({ email: group[n].email, emailOn: true }); added++; }
      catch (err) { if (err?.code !== 6) throw err; }
    }
  }
  return added;
}

const sameEmail = (a, b) => !!a && String(a).toLowerCase() === String(b || '').toLowerCase();
// Errors that would hit every other email too: a refused sign-in or Gmail's own sending limit.
const stopsAllEmail = err => err?.code === 'EAUTH' || /\b[45]\.4\.5\b|\b[45]\.7\.0\b|limit|quota/i.test(err?.response || '');

// `sender` is the Gmail address the emails come from. It has no say in who gets them.
// A test goes only to the account that signs in with `testEmail`, never to other users.
// `rehearse` is for the dev and qa sites: that account gets its real reminders from the site's own data, at any hour and as often
// as the job is run, or the sample when nothing is due. Nobody else registered there is ever sent anything.
export async function run({ db, mailer, sender, testEmail, sendPush, listUsers, url, now = new Date(), test = false, rehearse = '', maxEmails = MAX_EMAILS_A_DAY, log = console.log }) {
  const solo = test || !!rehearse;
  const count = { emails: 0, notifications: 0, removed: 0, waiting: 0, failed: 0 };
  const problem = (what, err) => { count.failed++; log(`${what} failed (${err?.statusCode || err?.responseCode || err?.code || err?.name || 'unknown'})`); };
  let saved = await db.collection('reminders').get();
  if (listUsers && !solo) {
    try {
      const added = await addRegistered(db, await listUsers(), new Set(saved.docs.map(d => d.id)));
      if (added) { log(`${added} registered users added.`); saved = await db.collection('reminders').get(); }
    } catch (err) {
      const status = err?.response?.status || err?.code || err?.name || 'unknown';
      log(`::warning::Could not read the list of registered users (${status}). ${status === 403 ? 'Give the service account the Firebase Authentication Viewer role. ' : ''}Everyone else still gets reminders.`);
    }
  }
  const people = saved.docs
    .filter(doc => !solo || sameEmail(testEmail, doc.data().email));

  const tally = db.doc('server/email'), utcDay = now.toISOString().slice(0, 10);
  const used = (await tally.get()).data();
  let sentToday = used?.day === utcDay ? used.count : 0, emailOpen = !!mailer;

  for (const doc of people) {
    const person = doc.data(), ref = doc.ref;
    try {
      const { today, hour } = localNow(person.tz, now), day = ymd(today);
      if (!solo && (hour < FROM_HOUR || hour >= TO_HOUR)) continue;
      // The database rules only accept the confirmed address that the person signs in with.
      const wantsEmail = !!mailer && person.emailOn !== false && !!person.email && (solo || person.lastEmail !== day);
      const devices = Object.entries(person.devices || {}).filter(([, d]) => isPushService(d?.endpoint) && (solo || d.last !== day));
      if (!wantsEmail && !devices.length) continue;

      let msg = testMessage(url, today), push = true;
      if (!test) {
        const vault = (await db.doc(`vaults/${doc.id}`).get()).data();
        const items = Array.isArray(vault?.items) ? vault.items.filter(i => i && typeof i === 'object') : [];
        const payments = toRemind(items, today), bills = wantsEmail ? billsToEnter(items, today) : [];
        if (payments.length || bills.length) {
          msg = buildMessage(payments, today, vault.currency || 'USD', url, bills);
          push = payments.length > 0; // new bills are only sent by email
        } else if (rehearse) log('Nothing is due on that account, so it gets the sample.');
        else continue;
      }

      if (wantsEmail && (!emailOpen || sentToday >= maxEmails)) count.waiting++;
      else if (wantsEmail) {
        try {
          await mailer.sendMail({ from: { name: `My money${rehearse && ` (${rehearse})`}`, address: sender }, to: { name: '', address: person.email }, subject: (rehearse && `[${rehearse}] `) + msg.subject, text: msg.text, html: msg.html });
          count.emails++; sentToday++;
          await tally.set({ day: utcDay, count: sentToday });
          if (!solo) await ref.update({ lastEmail: day });
        } catch (err) { problem('Email', err); if (stopsAllEmail(err)) emailOpen = false; }
      }

      for (const [id, device] of push ? devices : []) {
        try {
          await sendPush({ endpoint: device.endpoint, keys: device.keys }, pushPayload(msg, url));
          count.notifications++;
          if (!solo) await ref.update(new FieldPath('devices', id, 'last'), day);
        } catch (err) {
          // 404 and 410 mean the app was removed or notifications were turned off on that device.
          if (err?.statusCode === 404 || err?.statusCode === 410) { await ref.update(new FieldPath('devices', id), FieldValue.delete()); count.removed++; }
          else problem('Notification', err);
        }
      }
    } catch (err) { problem('One account', err); }
  }
  if (solo && !people.length) log('::warning::Nobody to test with. Set the TEST_EMAIL secret to the address you sign in to the app with, and sign in once on the site you are testing.');
  if (count.waiting) log(`::warning::${count.waiting} emails are held back by the email limit or an email error. The next hourly run tries again.`);
  log(`${rehearse ? `${rehearse}, test account only: ` : test ? 'Test: ' : ''}${count.emails} emails and ${count.notifications} notifications sent, ${count.removed} old devices removed, ${count.failed} failed.`);
  return count;
}

function gmail(user, password) {
  const sender = (user || '').trim();
  const mailer = sender && password
    ? nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, pool: true, maxConnections: 1, secure: true, auth: { user: sender, pass: password.replace(/\s/g, '') } })
    : null;
  return { sender, mailer };
}

function pusher({ publicKey, privateKey }, url) {
  const vapidDetails = { subject: url, publicKey, privateKey };
  return (sub, body) => webpush.sendNotification(sub, body, { vapidDetails, TTL: 12 * 3600, urgency: 'high', timeout: 20000 });
}

// Started by hand for dev or qa. The workflow has already signed in to that project, so there is no key here.
async function rehearseOn(site, projectId, { GMAIL_USER, GMAIL_APP_PASSWORD, TEST_EMAIL }) {
  const testEmail = (TEST_EMAIL || '').trim(), { sender, mailer } = gmail(GMAIL_USER, GMAIL_APP_PASSWORD);
  if (!projectId || !testEmail || !mailer) {
    console.log('::error::Set the GMAIL_USER, GMAIL_APP_PASSWORD and TEST_EMAIL secrets first. See reminders/README.md.');
    process.exitCode = 1;
    return;
  }
  const db = new Firestore({ projectId }), url = `https://${projectId}.web.app/`;
  const count = await run({ db, mailer, sender, testEmail, sendPush: pusher(await pushKeys(db), url), url, rehearse: site });
  mailer.close();
  if (!count.emails) console.log('::error::No email was sent. Check that emails are turned on in that account\'s settings on this site.');
  if (count.failed || !count.emails) process.exitCode = 1;
}

async function main() {
  const { FIREBASE_SERVICE_ACCOUNT, GMAIL_USER, GMAIL_APP_PASSWORD, TEST_EMAIL, TEST, TEST_SITE, TEST_PROJECT } = process.env;
  if (TEST_SITE) return rehearseOn(TEST_SITE, TEST_PROJECT, { GMAIL_USER, GMAIL_APP_PASSWORD, TEST_EMAIL });
  if (!FIREBASE_SERVICE_ACCOUNT) {
    console.log('::warning::Reminders are not set up yet. Add the secrets listed in reminders/README.md.');
    process.exitCode = TEST === 'true' ? 1 : 0;
    return;
  }
  let account;
  try { account = JSON.parse(FIREBASE_SERVICE_ACCOUNT); } catch { throw new Error('FIREBASE_SERVICE_ACCOUNT is not valid JSON. Paste the whole key file.'); }
  const db = new Firestore({ projectId: account.project_id, credentials: { client_email: account.client_email, private_key: account.private_key } });
  const url = `https://${account.project_id}.web.app/`;
  const keys = await pushKeys(db);

  const { sender, mailer } = gmail(GMAIL_USER, GMAIL_APP_PASSWORD);
  if (!mailer) console.log('::warning::Email is not set up, so only phone notifications are sent.');

  const sendPush = pusher(keys, url);
  const auth = new JWT({ email: account.client_email, key: account.private_key, scopes: ['https://www.googleapis.com/auth/cloud-platform'] });
  const listUsers = () => registeredUsers(async nextPageToken => (await auth.request({
    url: `https://identitytoolkit.googleapis.com/v1/projects/${account.project_id}/accounts:batchGet`, params: { maxResults: 500, ...(nextPageToken && { nextPageToken }) }
  })).data);
  const count = await run({ db, listUsers, mailer, sender, testEmail: (TEST_EMAIL || '').trim(), sendPush, url, test: TEST === 'true' });
  mailer?.close();
  if (count.failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().catch(err => { if (process.env.TEST_SITE) console.log(`::error::Could not open the ${process.env.TEST_SITE} database. Run scripts/setup-test-reminders.sh once (see reminders/README.md), wait 5 minutes and try again.`); console.error(`Reminder job failed: ${err.code || ''} ${err.name}`.trim()); if (/FIREBASE_SERVICE_ACCOUNT/.test(err.message)) console.error(err.message); process.exitCode = 1; });
}

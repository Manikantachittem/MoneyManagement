/**
 * Bank linking through Plaid.
 *
 * Secrets never reach the browser: the Plaid client id, secret and every access token stay here.
 *
 * Firestore layout (both paths are closed to browsers except where noted):
 *   plaidItems/{itemId}  { uid, accessToken, institution, createdAt }      server only
 *   linked/{uid}         { items: [...], connections: {...}, updatedAt }   the owner can read, never write
 *
 * The app shows linked/{uid}.items next to the items people add by hand in vaults/{uid}.
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret, defineString } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
// plaid/legacy is the long-standing, documented API surface of the Plaid Node SDK.
import { Configuration, PlaidApi, PlaidEnvironments, CountryCode, Products } from 'plaid/legacy';
import { toItems, NEEDS_RELOGIN, NOT_SUPPORTED, plaidErrorCode } from './mapping.js';
import { isFromPlaid } from './webhookVerify.js';

initializeApp();
const db = getFirestore();

const PLAID_CLIENT_ID = defineSecret('PLAID_CLIENT_ID');
const PLAID_SECRET = defineSecret('PLAID_SECRET');
const PLAID_ENV = defineString('PLAID_ENV', { default: 'sandbox', description: 'sandbox or production' });
const PLAID_COUNTRIES = defineString('PLAID_COUNTRIES', { default: 'US', description: 'Comma-separated country codes Plaid Link offers' });
const PLAID_WEBHOOK_URL = defineString('PLAID_WEBHOOK_URL', { default: '', description: 'Leave empty to use this project\'s plaidWebhook function' });
const SYNC_TIME_ZONE = 'America/New_York';

const secrets = [PLAID_CLIENT_ID, PLAID_SECRET];
const MAX_LINKS_PER_USER = 10;
const REFRESH_GAP_MS = 60_000;
const WEBHOOK_SYNC_GAP_MS = 30_000;

/** Where Plaid sends updates. Empty on the local emulators, since Plaid can't reach this computer. */
function webhookUrl() {
  if (PLAID_WEBHOOK_URL.value()) return PLAID_WEBHOOK_URL.value();
  if (process.env.FUNCTIONS_EMULATOR === 'true') return '';
  const project = process.env.GCLOUD_PROJECT || JSON.parse(process.env.FIREBASE_CONFIG || '{}').projectId;
  return project ? `https://us-central1-${project}.cloudfunctions.net/plaidWebhook` : '';
}

let client = null;
function plaid() {
  if (!client) {
    const env = PLAID_ENV.value() === 'production' ? 'production' : 'sandbox';
    client = new PlaidApi(
      new Configuration({
        basePath: PlaidEnvironments[env],
        baseOptions: { headers: { 'PLAID-CLIENT-ID': PLAID_CLIENT_ID.value(), 'PLAID-SECRET': PLAID_SECRET.value() } },
      }),
    );
  }
  return client;
}

const countries = () =>
  PLAID_COUNTRIES.value()
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter((c) => Object.values(CountryCode).includes(c));

/** Same rule as firestore.rules: signed in with a confirmed email. Returns the uid. */
function requireUser(request) {
  const auth = request.auth;
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  if (auth.token.email_verified !== true) throw new HttpsError('permission-denied', 'Confirm your email address first.');
  return auth.uid;
}

/** Load a Plaid Item and check it belongs to this user. */
async function ownItem(uid, itemId) {
  if (typeof itemId !== 'string' || !itemId || itemId.length > 200) throw new HttpsError('invalid-argument', 'Missing connection.');
  const snap = await db.doc(`plaidItems/${itemId}`).get();
  if (!snap.exists || snap.get('uid') !== uid) throw new HttpsError('not-found', 'That connection was not found.');
  return snap;
}

/** Turn a Plaid SDK error into something the app can show. */
function toHttpsError(err, fallback) {
  const code = plaidErrorCode(err);
  logger.error(fallback, code || err?.message);
  if (code === 'INVALID_API_KEYS' || code === 'INVALID_CLIENT_ID' || code === 'INVALID_SECRET') {
    return new HttpsError('failed-precondition', 'Bank linking is not set up correctly on the server (Plaid keys).');
  }
  return new HttpsError('internal', fallback);
}

/** Fetch balances (and holdings / card details when the bank offers them) for one Plaid Item and store them. */
async function syncItem(itemSnap) {
  const { uid, accessToken, institution } = itemSnap.data();
  const itemId = itemSnap.id;
  const api = plaid();
  let connection;
  let items = null;

  try {
    const acc = (await api.accountsGet({ access_token: accessToken })).data;
    const enabled = new Set([...(acc.item.products || []), ...(acc.item.billed_products || [])]);
    // Banks linked before webhooks existed (or after the URL changed) get pointed at the current one.
    const hook = webhookUrl();
    if (hook && acc.item.webhook !== hook) {
      await api.itemWebhookUpdate({ access_token: accessToken, webhook: hook }).catch((err) => logger.warn('Webhook update failed', itemId, plaidErrorCode(err)));
    }
    let holdings = [];
    let securities = [];
    let credit = [];
    if (enabled.has('investments')) {
      try {
        const h = (await api.investmentsHoldingsGet({ access_token: accessToken })).data;
        holdings = h.holdings;
        securities = h.securities;
      } catch (err) {
        if (!NOT_SUPPORTED.has(plaidErrorCode(err))) throw err;
      }
    }
    if (enabled.has('liabilities')) {
      try {
        credit = (await api.liabilitiesGet({ access_token: accessToken })).data.liabilities?.credit || [];
      } catch (err) {
        if (!NOT_SUPPORTED.has(plaidErrorCode(err))) throw err;
      }
    }
    items = toItems({ itemId, institution, accounts: acc.accounts, holdings, securities, credit });
    connection = { institution, status: 'ok', error: '', lastSync: new Date().toISOString() };
  } catch (err) {
    const code = plaidErrorCode(err);
    logger.warn('Sync failed', itemId, code || err?.message);
    connection = {
      institution,
      status: NEEDS_RELOGIN.has(code) ? 'relogin' : 'error',
      error: NEEDS_RELOGIN.has(code) ? 'Sign in to your bank again to keep this up to date.' : 'Could not update from your bank. It will try again later.',
    };
  }

  // Replace this connection's accounts in linked/{uid}; keep the last good numbers when a sync fails.
  const ref = db.doc(`linked/${uid}`);
  await db.runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data() || {};
    const connections = { ...(cur.connections || {}) };
    connections[itemId] = { ...(connections[itemId] || {}), ...connection };
    const kept = (cur.items || []).filter((i) => i.itemId !== itemId);
    const mine = items ?? (cur.items || []).filter((i) => i.itemId === itemId);
    tx.set(ref, { items: [...kept, ...mine], connections, updatedAt: new Date().toISOString() });
  });
  return connection;
}

/** Step 1 of linking (or reconnecting): a short-lived token that opens Plaid Link in the browser. */
export const plaidLinkToken = onCall({ secrets }, async (request) => {
  const uid = requireUser(request);
  const { purpose, itemId } = request.data || {};
  const req = {
    user: { client_user_id: uid },
    client_name: 'My money',
    language: 'en',
    country_codes: countries(),
  };
  if (itemId) {
    // Update mode: sign in to the same bank again. No products are passed.
    req.access_token = (await ownItem(uid, itemId)).get('accessToken');
  } else if (purpose === 'invest') {
    req.products = [Products.Investments];
    if (webhookUrl()) req.webhook = webhookUrl();
  } else {
    const count = (await db.collection('plaidItems').where('uid', '==', uid).count().get()).data().count;
    if (count >= MAX_LINKS_PER_USER) throw new HttpsError('resource-exhausted', `You can link up to ${MAX_LINKS_PER_USER} banks.`);
    req.products = [Products.Transactions];
    // Fill in card bills and any investment accounts at the same bank when it offers them.
    req.optional_products = [Products.Liabilities, Products.Investments];
    if (webhookUrl()) req.webhook = webhookUrl();
  }
  try {
    const res = await plaid().linkTokenCreate(req);
    return { linkToken: res.data.link_token };
  } catch (err) {
    throw toHttpsError(err, 'Could not start linking. Try again in a moment.');
  }
});

/** Step 2: Plaid Link hands the browser a public token; swap it here for an access token and store that server-side. */
export const plaidExchange = onCall({ secrets }, async (request) => {
  const uid = requireUser(request);
  const publicToken = request.data?.publicToken;
  if (typeof publicToken !== 'string' || !publicToken.startsWith('public-')) throw new HttpsError('invalid-argument', 'Missing token from Plaid.');
  const api = plaid();
  let accessToken, itemId, institution;
  try {
    const ex = (await api.itemPublicTokenExchange({ public_token: publicToken })).data;
    accessToken = ex.access_token;
    itemId = ex.item_id;
    const item = (await api.itemGet({ access_token: accessToken })).data.item;
    institution = item.institution_name || '';
    if (!institution && item.institution_id) {
      const inst = await api.institutionsGetById({ institution_id: item.institution_id, country_codes: countries() });
      institution = inst.data.institution.name;
    }
  } catch (err) {
    throw toHttpsError(err, 'Could not finish linking. Try again.');
  }
  const ref = db.doc(`plaidItems/${itemId}`);
  await ref.set({ uid, accessToken, institution: institution || 'Bank', createdAt: FieldValue.serverTimestamp() });
  const connection = await syncItem(await ref.get());
  return { itemId, institution, status: connection.status };
});

/** "Refresh now": update every linked bank for this user (at most once a minute). */
export const plaidRefresh = onCall({ secrets }, async (request) => {
  const uid = requireUser(request);
  const linked = (await db.doc(`linked/${uid}`).get()).data();
  if (linked?.updatedAt && Date.now() - Date.parse(linked.updatedAt) < REFRESH_GAP_MS) return { skipped: true };
  const snaps = await db.collection('plaidItems').where('uid', '==', uid).get();
  await Promise.all(snaps.docs.map(syncItem));
  return { refreshed: snaps.size };
});

/** After reconnecting in update mode, sync that one bank straight away. */
export const plaidSyncOne = onCall({ secrets }, async (request) => {
  const uid = requireUser(request);
  const snap = await ownItem(uid, request.data?.itemId);
  const connection = await syncItem(snap);
  return { status: connection.status };
});

/** Unlink: tell Plaid to drop the connection, then forget the token and the synced accounts. */
export const plaidUnlink = onCall({ secrets }, async (request) => {
  const uid = requireUser(request);
  const snap = await ownItem(uid, request.data?.itemId);
  try {
    await plaid().itemRemove({ access_token: snap.get('accessToken') });
  } catch (err) {
    // Already gone at Plaid is fine; anything else is logged but we still forget it locally.
    logger.warn('itemRemove failed', snap.id, plaidErrorCode(err) || err?.message);
  }
  await forgetItem(snap);
  return { ok: true };
});

/** Delete a bank's access token and its synced accounts. */
async function forgetItem(snap) {
  const uid = snap.get('uid');
  await snap.ref.delete();
  const ref = db.doc(`linked/${uid}`);
  await db.runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data() || {};
    const connections = { ...(cur.connections || {}) };
    delete connections[snap.id];
    tx.set(ref, { items: (cur.items || []).filter((i) => i.itemId !== snap.id), connections, updatedAt: new Date().toISOString() });
  });
}

/** Every morning (US Eastern time), refresh every linked bank for everyone. */
export const plaidDailySync = onSchedule({ schedule: 'every day 06:00', timeZone: SYNC_TIME_ZONE, secrets, timeoutSeconds: 540 }, async () => {
  const snaps = await db.collection('plaidItems').get();
  for (const snap of snaps.docs) {
    try {
      await syncItem(snap);
    } catch (err) {
      logger.error('Daily sync failed', snap.id, err?.message);
    }
  }
  logger.info(`Daily sync done for ${snaps.size} connections`);
});

// --- Webhooks ---------------------------------------------------------------
// Plaid calls this when a bank has new balances, holdings or card details, or when a
// connection breaks. We check Plaid's signature, then re-sync that one bank.

const keyCache = new Map();

async function plaidKey(kid) {
  if (!keyCache.has(kid)) {
    const res = await plaid().webhookVerificationKeyGet({ key_id: kid });
    keyCache.set(kid, res.data.key);
  }
  return keyCache.get(kid);
}

/** Webhook types that mean "this bank has something new"; anything else for a known item also re-syncs. */
const RESYNC = new Set(['TRANSACTIONS', 'HOLDINGS', 'INVESTMENTS_TRANSACTIONS', 'LIABILITIES', 'ITEM']);

export const plaidWebhook = onRequest({ secrets, cors: false }, async (req, res) => {
  if (req.method !== 'POST') return void res.status(405).send('POST only');
  try {
    if (!(await isFromPlaid(req.get('plaid-verification'), req.rawBody || Buffer.from(''), plaidKey))) {
      logger.warn('Rejected a webhook that is not from Plaid');
      return void res.status(401).send('Bad signature');
    }
  } catch (err) {
    logger.error('Webhook check failed', plaidErrorCode(err) || err?.message);
    return void res.status(500).send('Could not check signature');
  }

  const { webhook_type: type, webhook_code: code, item_id: itemId } = req.body || {};
  logger.info('Plaid webhook', type, code, itemId);
  // Answer quickly; Plaid retries on slow or failed responses.
  if (!itemId || !RESYNC.has(type)) return void res.status(200).send('ignored');
  const snap = await db.doc(`plaidItems/${itemId}`).get();
  if (!snap.exists) return void res.status(200).send('unknown item');
  if (type === 'ITEM' && code === 'USER_PERMISSION_REVOKED') {
    // The person removed access at their bank or on my.plaid.com: forget it like Unlink does.
    await forgetItem(snap);
    return void res.status(200).send('removed');
  }
  const conn = (await db.doc(`linked/${snap.get('uid')}`).get()).get(`connections.${itemId}`);
  if (conn?.lastSync && Date.now() - Date.parse(conn.lastSync) < WEBHOOK_SYNC_GAP_MS && type !== 'ITEM') {
    return void res.status(200).send('recently synced');
  }
  await syncItem(snap);
  res.status(200).send('ok');
});

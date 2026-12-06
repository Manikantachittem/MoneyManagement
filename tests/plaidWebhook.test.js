import { describe, it, expect } from 'vitest';
import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import { isFromPlaid } from '../functions/webhookVerify.js';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwk = { ...publicKey.export({ format: 'jwk' }), alg: 'ES256', use: 'sig', created_at: 1, expired_at: null };
const getKey = async (kid) => (kid === 'k1' ? jwk : null);
const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

function token(body, { iat = Math.floor(Date.now() / 1000), kid = 'k1', alg = 'ES256', key = privateKey } = {}) {
  const head = enc({ alg, kid, typ: 'JWT' });
  const claims = enc({ iat, request_body_sha256: createHash('sha256').update(body).digest('hex') });
  const sig = sign('sha256', Buffer.from(head + '.' + claims), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${head}.${claims}.${sig}`;
}

const body = Buffer.from('{\n  "webhook_type": "HOLDINGS",\n  "item_id": "abc"\n}');

describe('Plaid webhook verification', () => {
  it('accepts a fresh, correctly signed webhook', async () => {
    expect(await isFromPlaid(token(body), body, getKey)).toBe(true);
  });
  it('rejects a changed body', async () => {
    expect(await isFromPlaid(token(body), Buffer.from(body.toString().replace('abc', 'xyz')), getKey)).toBe(false);
  });
  it('rejects an old webhook', async () => {
    expect(await isFromPlaid(token(body, { iat: Math.floor(Date.now() / 1000) - 600 }), body, getKey)).toBe(false);
  });
  it('rejects another key, unknown key ids, other algorithms and junk', async () => {
    const other = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
    expect(await isFromPlaid(token(body, { key: other }), body, getKey)).toBe(false);
    expect(await isFromPlaid(token(body, { kid: 'nope' }), body, getKey)).toBe(false);
    expect(await isFromPlaid(token(body, { alg: 'HS256' }), body, getKey)).toBe(false);
    expect(await isFromPlaid('not.a.jwt', body, getKey)).toBe(false);
    expect(await isFromPlaid(undefined, body, getKey)).toBe(false);
  });
});

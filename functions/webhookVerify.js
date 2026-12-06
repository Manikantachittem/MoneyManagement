/**
 * Check that a webhook really came from Plaid (https://plaid.com/docs/api/webhooks/webhook-verification/).
 * Pure apart from getKey, so it can be unit tested.
 */
import { createHash, createPublicKey, timingSafeEqual, verify } from 'node:crypto';

const b64url = (part) => Buffer.from(part, 'base64url');

/**
 * True when the Plaid-Verification JWT is ES256-signed by Plaid's key, issued in the last 5 minutes,
 * and its request_body_sha256 matches the exact body received.
 * getKey(kid) returns Plaid's JWK for that key id (from /webhook_verification_key/get).
 */
export async function isFromPlaid(jwt, rawBody, getKey, now = Date.now()) {
  if (typeof jwt !== 'string') return false;
  const parts = jwt.split('.');
  if (parts.length !== 3) return false;
  let header, claims;
  try {
    header = JSON.parse(b64url(parts[0]).toString('utf8'));
    claims = JSON.parse(b64url(parts[1]).toString('utf8'));
  } catch {
    return false;
  }
  if (header.alg !== 'ES256' || !header.kid) return false;
  const jwk = await getKey(header.kid);
  if (!jwk || (jwk.expired_at && jwk.expired_at * 1000 < now)) return false;
  const { kty, crv, x, y } = jwk;
  let ok = false;
  try {
    ok = verify('sha256', Buffer.from(parts[0] + '.' + parts[1]), { key: createPublicKey({ key: { kty, crv, x, y }, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, b64url(parts[2]));
  } catch {
    return false;
  }
  if (!ok) return false;
  if (typeof claims.iat !== 'number' || now / 1000 - claims.iat > 5 * 60) return false;
  const want = Buffer.from(createHash('sha256').update(rawBody).digest('hex'));
  const got = Buffer.from(String(claims.request_body_sha256 || ''));
  return want.length === got.length && timingSafeEqual(want, got);
}

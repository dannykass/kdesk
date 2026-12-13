// K Desk cs/jwt v2 - HS256 JWT 검증/발급 (K Desk 가 직접 발급하는 문의 세션 토큰)
import crypto from 'node:crypto';

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const fromB64url = (s) => Buffer.from(s, 'base64url');

export function signJwt(payload, secret, header = { alg: 'HS256', typ: 'JWT' }) {
  const h = b64url(JSON.stringify(header));
  const p = b64url(JSON.stringify(payload));
  const sig = b64url(crypto.createHmac('sha256', secret).update(`${h}.${p}`).digest());
  return `${h}.${p}.${sig}`;
}

export function verifyJwt(token, secret, { requireExp = true } = {}) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new HttpError(401, 'invalid_token');
  const [h, p, s] = parts;
  let header;
  try { header = JSON.parse(fromB64url(h).toString('utf8')); } catch { throw new HttpError(401, 'invalid_token'); }
  if (header.alg !== 'HS256') throw new HttpError(401, 'unsupported_alg');
  const expected = crypto.createHmac('sha256', secret).update(`${h}.${p}`).digest();
  const actual = fromB64url(s);
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    throw new HttpError(401, 'bad_signature');
  }
  let claims;
  try { claims = JSON.parse(fromB64url(p).toString('utf8')); } catch { throw new HttpError(401, 'invalid_token'); }
  const now = Math.floor(Date.now() / 1000);
  if (claims.exp == null && requireExp) throw new HttpError(401, 'exp_required');
  if (claims.exp != null && claims.exp < now) throw new HttpError(401, 'token_expired');
  return claims;
}

export class HttpError extends Error {
  constructor(status, code, detail) {
    super(code);
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

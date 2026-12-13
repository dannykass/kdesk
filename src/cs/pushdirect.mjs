// K Desk cs/pushdirect v1 - 답장 알림을 FCM(HTTP v1) · APNs(토큰 인증)로 직접 보내기
// 외부 라이브러리 없이 WebCrypto 로 서명합니다.
//  · FCM : Firebase 서비스 계정 JSON(FCM_SERVICE_ACCOUNT) → RS256 JWT → Google OAuth 액세스 토큰 → messages:send
//          Android 와 Firebase 를 쓰는 iOS 앱 모두 FCM 토큰으로 보냄
//  · APNs: Apple .p8 키(APNS_KEY) + 키 ID + 팀 ID → ES256 JWT → api.push.apple.com/3/device/<토큰>
//          Firebase 없이 iOS 기기 토큰(64자리 hex)을 바로 쓰는 앱용
// 결과: { ok, invalid, suspect } — invalid 면 그 토큰은 더 이상 못 쓰니 지움, suspect 면 실패 횟수를 세다가 지움

const enc = new TextEncoder();
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlJson = (o) => b64url(enc.encode(JSON.stringify(o)));

/** PEM(줄바꿈이 빠졌어도 됨) → DER 바이트 */
export function pemToDer(pem) {
  const body = String(pem || '')
    .replace(/\\n/g, '\n')
    .replace(/-----BEGIN [A-Z ]+-----/g, '').replace(/-----END [A-Z ]+-----/g, '')
    .replace(/[^A-Za-z0-9+/=]/g, '');
  if (!body) throw new Error('empty_key');
  return Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
}

async function signJwt(header, claims, key, algo) {
  const input = `${b64urlJson(header)}.${b64urlJson(claims)}`;
  const sig = await crypto.subtle.sign(algo, key, enc.encode(input));
  return `${input}.${b64url(sig)}`;   // ECDSA 는 WebCrypto 가 r||s(64바이트)로 줘서 JWT ES256 형식 그대로
}

/* ───────── FCM ───────── */
export function parseServiceAccount(raw) {
  let sa;
  try { sa = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { throw new Error('fcm_bad_service_account'); }
  if (!sa?.client_email || !sa?.private_key || !sa?.project_id) throw new Error('fcm_bad_service_account');
  return sa;
}

const tokenCache = new Map();   // client_email → { token, exp }
export async function fcmAccessToken(sa, { fetchImpl = fetch } = {}) {
  const hit = tokenCache.get(sa.client_email);
  if (hit && hit.exp - 300 > Date.now() / 1000) return hit.token;
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const assertion = await signJwt({ alg: 'RS256', typ: 'JWT' },
    { iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: sa.token_uri || 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 },
    key, { name: 'RSASSA-PKCS1-v1_5' });
  const r = await fetchImpl(sa.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${assertion}`,
    signal: AbortSignal.timeout(10000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw Object.assign(new Error('fcm_auth_failed'), { detail: `${r.status} ${JSON.stringify(j).slice(0, 200)}` });
  tokenCache.set(sa.client_email, { token: j.access_token, exp: now + (j.expires_in || 3600) });
  return j.access_token;
}

/** FCM 메시지 본문 (알림 + 데이터). 데이터 값은 모두 문자열이어야 함 */
export function fcmMessage(token, { title, body, data = {}, androidChannel = '' }) {
  const strData = Object.fromEntries(Object.entries(data).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)]));
  return { message: {
    token,
    notification: { title, body },
    data: strData,
    android: { priority: 'high', notification: { sound: 'default', ...(androidChannel ? { channel_id: androidChannel } : {}) } },
    apns: { headers: { 'apns-priority': '10' }, payload: { aps: { sound: 'default' } } },
  } };
}

export async function sendFcm(sa, token, msg, { fetchImpl = fetch } = {}) {
  const access = await fcmAccessToken(sa, { fetchImpl });
  const r = await fetchImpl(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`, {
    method: 'POST', headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(fcmMessage(token, msg)), signal: AbortSignal.timeout(10000),
  });
  if (r.ok) return { ok: true };
  const j = await r.json().catch(() => ({}));
  const code = j?.error?.details?.find?.((d) => d.errorCode)?.errorCode || j?.error?.status || '';
  // 앱 삭제·토큰 만료 = UNREGISTERED(404) → 바로 지움 / 토큰 형식 오류 등 INVALID_ARGUMENT(400) → 여러 번 실패하면 지움 (설정 실수일 수도 있어서)
  const invalid = r.status === 404 || code === 'UNREGISTERED';
  const suspect = !invalid && r.status === 400;
  if (r.status === 401) tokenCache.delete(sa.client_email);
  return { ok: false, invalid, suspect, status: r.status, error: code || `http_${r.status}`, detail: JSON.stringify(j).slice(0, 300) };
}

/* ───────── APNs ───────── */
const apnsJwtCache = new Map();   // keyId → { jwt, at }
export async function apnsJwt({ key, keyId, teamId }) {
  const hit = apnsJwtCache.get(keyId);
  if (hit && Date.now() - hit.at < 45 * 60 * 1000) return hit.jwt;   // Apple: 20분~60분 사이에 새로 만들 것
  const k = await crypto.subtle.importKey('pkcs8', pemToDer(key), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const jwt = await signJwt({ alg: 'ES256', kid: keyId }, { iss: teamId, iat: Math.floor(Date.now() / 1000) }, k, { name: 'ECDSA', hash: 'SHA-256' });
  apnsJwtCache.set(keyId, { jwt, at: Date.now() });
  return jwt;
}

/** APNs 알림 본문. 커스텀 키(kdesk, ticket_id …)는 aps 바깥 최상위에 */
export function apnsPayload({ title, body, data = {} }) {
  return { aps: { alert: { title, body }, sound: 'default' }, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v != null && v !== '')) };
}

export async function sendApns(cfg, deviceToken, msg, { fetchImpl = fetch } = {}) {
  const host = cfg.sandbox ? 'api.sandbox.push.apple.com' : 'api.push.apple.com';
  const r = await fetchImpl(`https://${host}/3/device/${encodeURIComponent(deviceToken)}`, {
    method: 'POST',
    headers: { authorization: `bearer ${await apnsJwt(cfg)}`, 'apns-topic': cfg.bundleId, 'apns-push-type': 'alert', 'apns-priority': '10', 'content-type': 'application/json' },
    body: JSON.stringify(apnsPayload(msg)), signal: AbortSignal.timeout(10000),
  });
  if (r.ok) return { ok: true };
  const j = await r.json().catch(() => ({}));
  const reason = j.reason || `http_${r.status}`;
  if (reason === 'ExpiredProviderToken' || reason === 'InvalidProviderToken') apnsJwtCache.delete(cfg.keyId);
  // 앱 삭제 = 410 Unregistered → 바로 지움
  // BadDeviceToken / DeviceTokenNotForTopic = 토큰이 잘못됐거나 개발용(sandbox)·운영 환경, 번들 ID 설정이 안 맞음 → 여러 번 실패하면 지움
  const invalid = r.status === 410 || reason === 'Unregistered';
  const suspect = !invalid && ['BadDeviceToken', 'DeviceTokenNotForTopic'].includes(reason);
  return { ok: false, invalid, suspect, status: r.status, error: reason };
}

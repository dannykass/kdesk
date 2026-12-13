// K Desk cs/webhook v1 - 답장 알림을 우리 게임 서버(또는 푸시 서버)로 보내기
// 상담원이 답장하면 설정한 주소로 POST 합니다. 받은 서버가 FCM·APNs·자체 푸시로 유저에게 알리면 돼요.
//   헤더 X-KDesk-Signature: sha256=<본문을 PUSH_WEBHOOK_SECRET 으로 HMAC-SHA256 한 hex> (비밀값을 넣었을 때만)
//   본문 예: { "event": "reply", "user_id": "12345", "game_env": "live", "ticket_id": 42, "lang": "ko",
//             "category": "login_issue", "title": "고객센터", "body": "문의하신 내용에 답변이 도착했어요.", "deep_link": "", "sent_at": 1700000000 }

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function sendWebhook({ url, secret, payload, dryRun = false }) {
  const body = JSON.stringify(payload);
  if (dryRun || !url) {
    console.log(`[push] ${url ? 'DRY_RUN' : '미설정(웹훅 주소)'} webhook ${body}`);
    return { dryRun: true };
  }
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'User-Agent': 'KDesk-Webhook/1' };
  if (secret) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    headers['X-KDesk-Signature'] = 'sha256=' + hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
  }
  const r = await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw Object.assign(new Error('webhook_failed'), { detail: `${r.status} ${(await r.text().catch(() => '')).slice(0, 200)}` });
  return { ok: true };
}

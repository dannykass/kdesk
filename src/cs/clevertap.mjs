// K Desk cs/clevertap v1 - 답장 알림을 CleverTap 으로 (개발 탭 > 게임 연동 > 답장 알림 = CleverTap 일 때)
//   이벤트 방식: POST /1/upload 로 이벤트만 보내고 CleverTap 캠페인이 푸시 / 직접 발송: POST /1/send/push.json (Identity = 게임 유저 ID)
//   push_dry_run 이면 실제 발송 없이 보낼 내용만 로그로 남김. 유저가 푸시 수신 거부면 CleverTap 이 보내지 않음

export function createCleverTap({ accountId, passcode, region, dryRun, androidChannel }) {
  const host = region ? `${region}.api.clevertap.com` : 'api.clevertap.com';
  const configured = Boolean(accountId && passcode);

  async function sendPush({ identity, title, body, deepLink, tagGroup = 'cs-reply', extras = {} }) {
    const android = { ...extras };   // 커스텀 키 — 앱의 푸시 콜백에 그대로 전달됨
    if (deepLink) android.deep_link = deepLink;
    if (androidChannel) android.wzrk_cid = androidChannel; // Android 8+ 알림 채널 ID
    const payload = {
      to: { Identity: [String(identity)] },
      tag_group: tagGroup,
      respect_frequency_caps: false, // 답장 알림은 빈도 제한과 무관하게 보냄
      content: { title, body, platform_specific: { android, ios: { ...extras, ...(deepLink ? { deep_link: deepLink } : {}) } } },
    };
    if (dryRun || !configured) {
      console.log(`[push] ${configured ? 'DRY_RUN' : '미설정(CLEVERTAP_*)'} ${JSON.stringify(payload)}`);
      return { dryRun: true };
    }
    const r = await fetch(`https://${host}/1/send/push.json`, {
      method: 'POST',
      headers: { 'X-CleverTap-Account-Id': accountId, 'X-CleverTap-Passcode': passcode, 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    const out = await r.json().catch(() => ({}));
    // 실패 예: code 84 = Identity가 CleverTap에 없음
    if (!r.ok || out.status === 'fail') throw Object.assign(new Error('clevertap_push_failed'), { detail: `${r.status} ${JSON.stringify(out)}` });
    return out;
  }

  // 이벤트 업로드 (POST /1/upload) - 젠데스크 때처럼 "CS Replied" 이벤트만 보내고, 푸시는 CleverTap 캠페인(이벤트 트리거)이 발송
  async function sendEvent({ identity, name, data = {} }) {
    const payload = { d: [{ identity: String(identity), type: 'event', evtName: name, evtData: data }] };
    if (dryRun || !configured) {
      console.log(`[push] ${configured ? 'DRY_RUN' : '미설정(CLEVERTAP_*)'} event ${JSON.stringify(payload)}`);
      return { dryRun: true };
    }
    const r = await fetch(`https://${host}/1/upload`, {
      method: 'POST',
      headers: { 'X-CleverTap-Account-Id': accountId, 'X-CleverTap-Passcode': passcode, 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || out.status === 'fail' || (out.unprocessed && out.unprocessed.length)) throw Object.assign(new Error('clevertap_event_failed'), { detail: `${r.status} ${JSON.stringify(out)}` });
    return out;
  }

  return { sendPush, sendEvent, configured };
}

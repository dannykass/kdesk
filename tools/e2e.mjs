// K Desk e2e v3 (v3: App ID·유저 ID 세션 · HMAC 신원 확인 · 비로그인 / v2: FCM·APNs 직접 알림) - 전체 흐름 점검 (접수 → 배정 → 답장 → 알림 → 해결 → 자동 해결 → 장애 묶기 → 리포트 → 설정 · 먼저 보내기 · 로그인)
// 실행: npm run dev 로 띄운 뒤 다른 창에서 npm test  (또는 node tools/e2e.mjs http://127.0.0.1:8787)
// 필요: .dev.vars 에 ENVIRONMENT=local, DEV_AUTH_EMAIL=admin@example.com (로컬 자동 로그인)
import crypto from 'node:crypto';
const BASE = process.argv[2] || 'http://127.0.0.1:8787';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) fails++; };

async function call(method, p, body, token) {
  const r = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
const agent = (method, p, body) => call(method, '/api' + p, body);   // 로컬은 DEV_AUTH_EMAIL 로 로그인
const userToken = async (usn) => (await call('GET', `/dev/token?usn=${usn}`)).json.token;
const newTicket = (token, category, lang, detail) => call('POST', '/cs/tickets', {
  category, lang, answers: [{ label: '상세 내용', value: detail }],
  context: { locale: lang === 'ja' ? 'ja-JP' : 'zh-TW', platform: 'Android', app_version: '3.2.1', device_model: 'Pixel 8', purchase_level: 5 },
}, token);

// 0) 상담사 등록 (언어별 자동 배정)
await agent('PUT', '/agents/mina@example.com', { name: 'Mina', role: 'agent', langs: 'ja' });
await agent('PUT', '/agents/lin@example.com', { name: 'Lin', role: 'agent', langs: 'zh-hant' });
await agent('PUT', '/dev/integration', { live: { push_provider: 'webhook', push_webhook_url: 'https://example.com/kdesk-hook', push_dry_run: true } });   // 알림은 로그만
const me = await agent('GET', '/me');
ok(me.status === 200 && me.json.agent?.role === 'admin', `상담사 로그인 (${me.json.agent?.email})`);

// 1) 유저 접수
const usn = String(9000000 + Math.floor(Math.random() * 99999));
const token = await userToken(usn);
ok(!!token, `테스트 토큰 (usn ${usn})`);
const ui = await call('GET', '/cs/ui');
ok(ui.status === 200 && ui.json.form?.categories?.length > 0, `문의 화면 구성 (/cs/ui) 유형 ${ui.json.form?.categories?.length}개`);
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const c = await call('POST', '/cs/tickets', {
  category: 'payment_inquiry', lang: 'ja',
  answers: [{ label: '구매처', value: 'Google Play' }, { label: '상세 내용', value: '3000円のチップパックを買いましたがチップが届いていません' }],
  context: { locale: 'ja-JP', platform: 'Android', app_version: '3.2.1', device_model: 'Pixel 8', purchase_level: 7, total_payment: 12000 },
  attachments: [{ filename: 'receipt.png', data: png, mime: 'image/png' }],
}, token);
const id = c.json.ticket_id;
ok(c.status === 201 && id, `문의 접수 → 티켓 #${id}`);

let th = await call('GET', '/cs/thread', null, token);
ok(th.json.ticket?.id === id && !th.json.ticket.closed && th.json.messages.length === 1, '앱 대화 화면: 접수 양식 1건');
ok(th.json.messages[0]?.attachments?.[0] === 'receipt.png', '첨부 파일 저장 (R2)');

// 2) 상담사 화면
let d = await agent('GET', `/tickets/${id}`);
ok(d.json.ticket?.assignee === 'mina@example.com', `언어별 자동 배정 → ${d.json.ticket?.assignee}`);
ok(d.json.ticket?.category === 'payment_inquiry' && JSON.parse(d.json.ticket.attrs).purchase_level === 7, '분류·유저 정보 저장');
const views = await agent('GET', '/views');
ok(views.json.find((v) => v.key === 'sensitive')?.count >= 1, `뷰 건수: 결제·보상 ${views.json.find((v) => v.key === 'sensitive')?.count}건`);
{ // 문의 유형은 채팅 SDK 한 곳: 저장하면 상담원 앱 유형 이름도 맞춰짐, 결제·보상 뷰는 유형 조건
  const cs = (await call('GET', '/admin/api/settings')).json.settings;
  const pay = cs.form.categories.find((c) => c.id === 'payment_inquiry'), old = pay.name.en;
  pay.name.en = 'Payment (e2e)';
  await call('PUT', '/admin/api/settings', cs);
  ok((await agent('GET', '/meta')).json.categories.find((c) => c.code === 'payment_inquiry')?.name_ko === 'Payment (e2e)', '채팅 SDK 이름(설치 언어 = 영어) → 상담원 앱 유형 이름');
  pay.name.en = old; await call('PUT', '/admin/api/settings', cs);
  const sv = (await agent('GET', '/views/all')).json.find((v) => v.key === 'sensitive');
  ok(JSON.stringify(sv.conditions).includes('"field":"category"') && !JSON.stringify(sv.conditions).includes('"field":"sensitive"'), '결제·보상 뷰는 유형 조건으로');
  const rn = await agent('POST', '/categories/game_error/rename', { to: 'game_error_e2e' });
  const cs2 = (await call('GET', '/admin/api/settings')).json.settings;
  ok(rn.status === 200 && cs2.form.categories.some((c) => c.id === 'game_error_e2e') && cs2.categoryAliases.game_error === 'game_error_e2e', '태그명 변경(채팅 SDK 버튼과 같은 API): 유형·별칭 함께 바뀜');
  await agent('POST', '/categories/game_error_e2e/rename', { to: 'game_error' });
}

// 3) 상담사 답장 → 유저에게 보임 + 상태 '유저 응답 대기' + 푸시
await agent('POST', `/tickets/${id}/reply`, { body: 'お問い合わせありがとうございます。購入履歴を確認いたします。' });
await agent('POST', `/tickets/${id}/reply`, { body: '구매 내역 조회 필요 (내부 메모)', internal: true });
th = await call('GET', '/cs/thread', null, token);
ok(th.json.messages.length === 2 && th.json.messages[1].from === 'agent', '상담사 답장이 앱에 보임 (내부 메모는 숨김)');
ok(th.json.ticket.agent_name === 'Mina', `앱 말풍선 이름 → ${th.json.ticket.agent_name}`);
const unread = await call('GET', '/cs/unread?last_seen=0', null, token);
ok(unread.json.unread === 1, `안 읽은 답장 ${unread.json.unread}건`);
d = await agent('GET', `/tickets/${id}`);
ok(d.json.ticket.status === 'pending_user' && d.json.ticket.first_response_at, `상태 → ${d.json.ticket.status}, 첫 응답 시각 기록`);
await sleep(1500);
d = await agent('GET', `/tickets/${id}`);
ok(d.json.events.some((e) => e.action === 'push'), '답장 알림 작업 실행 (웹훅 dry-run)');

// 4) 유저 재문의 → 진행 중으로
const r2 = await call('POST', '/cs/messages', { ticket_id: id, body: '注文番号は GPA.1234-5678 です' }, token);
d = await agent('GET', `/tickets/${id}`);
ok(r2.status === 201 && d.json.ticket.status === 'open', `유저 추가 메시지 → 상태 ${d.json.ticket.status}`);

// 5) 다른 유저는 이 티켓에 못 씀
const other = await userToken('8000001');
const r3 = await call('POST', '/cs/messages', { ticket_id: id, body: 'hack' }, other);
ok(r3.status === 404, '다른 유저의 티켓 접근 차단');

// 6) 해결 → 앱에서 같은 대화 유지, 유저가 답하면 다시 진행 중 / 종료 → 앱에서 끝난 대화, 새 메시지는 409
await agent('PATCH', `/tickets/${id}`, { status: 'solved' });
th = await call('GET', '/cs/thread', null, token);
const r4a = await call('POST', '/cs/messages', { ticket_id: id, body: 'まだですか' }, token);
ok(!th.json.ticket.closed && r4a.status < 300 && (await agent('GET', `/tickets/${id}`)).json.ticket.status === 'open', '해결된 문의는 대화 유지, 유저가 답하면 다시 진행 중');
await agent('PATCH', `/tickets/${id}`, { status: 'closed' });
th = await call('GET', '/cs/thread', null, token);
const r4 = await call('POST', '/cs/messages', { ticket_id: id, body: 'まだですか' }, token);
ok(th.json.ticket.closed && r4.status === 409, '종료된 문의는 앱에서 끝난 대화, 새 문의로 접수 유도');

// 7) 이력
d = await agent('GET', `/tickets/${id}`);
const acts = d.json.events.map((e) => e.action);
ok(['created', 'assigned', 'replied', 'note', 'status', 'push'].every((a) => acts.includes(a)), `이력 기록: ${[...new Set(acts)].join(', ')}`);

// 8) 자동 해결 (Cron): 유저 응답 대기 48시간 → 해결
const t2 = await newTicket(await userToken('7000001'), 'game_question', 'ja', 'スロットの遊び方を教えてください');
await agent('POST', `/tickets/${t2.json.ticket_id}/reply`, { body: 'ご案内いたします。' });
await agent('PUT', '/settings', { auto_solve_hours: '0' });
await sleep(1100);
const cron = await call('POST', '/dev/cron');
d = await agent('GET', `/tickets/${t2.json.ticket_id}`);
ok(d.json.ticket.status === 'solved', `Cron 자동 해결 (${JSON.stringify(cron.json)})`);
await agent('PUT', '/settings', { auto_solve_hours: '48' });

// 9) 장애 감지: 10분 안에 같은 유형 3건 → 장애 티켓 + 일괄 안내
await agent('PUT', '/settings', { incident_threshold: '3' });
const ids = [];
for (let i = 0; i < 3; i++) ids.push((await newTicket(await userToken(String(6000000 + i)), 'game_error', 'zh-hant', '遊戲一直閃退')).json.ticket_id);
d = await agent('GET', `/tickets/${ids[2]}`);
const inc = d.json.ticket.incident_id;
ok(!!inc, `장애 티켓 자동 생성 → #${inc}`);
const b = await agent('POST', `/tickets/${inc}/incident-reply`, { body: '目前伺服器正在維修中，修復後將另行通知。', solve: false });
ok(b.json.count >= 3, `장애 일괄 안내 ${b.json.count}명`);
const th6 = await call('GET', '/cs/thread', null, await userToken('6000000'));
ok(th6.json.messages.some((m) => m.from === 'agent' && m.body.includes('維修')), '일괄 안내가 각 유저 앱에 보임');
await agent('PUT', '/settings', { incident_threshold: '30' });

// 10) 리포트
const rep = await agent('GET', '/reports?days=7');
ok(rep.json.kpi?.total >= 5, `리포트: 7일 ${rep.json.kpi?.total}건, 유형 ${rep.json.by_category?.length}종`);

// 11) 내 프로필 · 앱 표시 이름 → 유저 앱 말풍선 이름
await agent('PUT', '/agents/mina@example.com', { name: 'Mina', public_name: 'ミナ', role: 'agent', langs: 'ja' });
const tA = await userToken(String(5100000 + Math.floor(Math.random() * 9999)));
const cA = await newTicket(tA, 'game_question', 'ja', '質問です');
let thA = await call('GET', '/cs/thread', null, tA);
ok(thA.json.ticket.agent_name === 'ミナ', `앱 표시 이름 반영 → ${thA.json.ticket.agent_name}`);
const prof = await agent('PATCH', '/me', { name: 'Admin', public_name: 'Mina' });
ok(prof.json.public_name === 'Mina', '내 프로필 저장 (사내 이름 · 앱 표시 이름)');
await agent('PUT', '/agents/mina@example.com', { name: 'Mina', public_name: '', role: 'agent', langs: 'ja' });
thA = await call('GET', '/cs/thread', null, tA);
ok(thA.json.ticket.agent_name === 'Mina', `앱 표시 이름이 없으면 사내 이름 → ${thA.json.ticket.agent_name}`);
await agent('PATCH', `/tickets/${cA.json.ticket_id}`, { assignee: '' });
thA = await call('GET', '/cs/thread', null, tA);
ok(thA.json.ticket.agent_name === '', `담당자 없으면 이름 비움 (채팅 화면 기본 표기) → '${thA.json.ticket.agent_name}'`);

// 12) 팀원 초대
const invEmail = `new${Date.now() % 100000}@example.com`;
const inv = await agent('POST', '/agents/invite', { email: invEmail, name: '신규', public_name: 'Mio', role: 'agent', langs: 'ja' });
ok(inv.status === 200 && inv.json.invite_text?.includes('K Desk') && /\/login#invite=[\w-]{20,}$/.test(inv.json.link), `팀원 초대 → 초대 링크·안내문 생성`);
{ // 초대 링크로 비밀번호 정하기 → 로그인
  const tok = inv.json.link.split('invite=')[1];
  ok((await call('GET', `/auth/invite?token=${tok}`)).json.email === invEmail, '초대 링크 확인');
  ok((await call('POST', '/auth/invite', { token: tok, password: 'short' })).status === 400, '짧은 비밀번호 거부');
  ok((await call('POST', '/auth/invite', { token: tok, password: 'e2e-password-1' })).status === 200, '초대 링크로 비밀번호 정하기');
  ok((await call('GET', `/auth/invite?token=${tok}`)).status === 404, '쓴 초대 링크는 다시 못 씀');
  const lg = await fetch(BASE + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: invEmail, password: 'e2e-password-1' }) });
  const ck = (lg.headers.get('set-cookie') || '').split(';')[0];
  ok(lg.status === 200 && ck.startsWith('kd_sid='), '이메일·비밀번호 로그인');
  const meR = await fetch(BASE + '/api/me', { headers: { cookie: ck } });
  ok((await meR.json()).agent?.email === invEmail, '세션 쿠키로 내 정보');
  ok((await call('POST', '/auth/login', { email: invEmail, password: 'wrong-password' })).status === 401, '틀린 비밀번호 거부');
  const csrfR = await fetch(BASE + '/api/me/password', { method: 'POST', headers: { cookie: ck, origin: 'https://evil.example', 'Content-Type': 'text/plain' }, body: '{}' });
  ok(csrfR.status === 403, '다른 사이트에서 보낸 요청 거부 (CSRF)');
  await agent('PUT', `/agents/${encodeURIComponent(invEmail)}`, { name: '신규', role: 'agent', langs: 'ja', active: false });
  ok((await fetch(BASE + '/api/me', { headers: { cookie: ck } })).status === 401, '비활성화하면 로그인 세션도 끊김');
  await agent('PUT', `/agents/${encodeURIComponent(invEmail)}`, { name: '신규', role: 'agent', langs: '', active: true });
}
let meta = await agent('GET', '/meta');
ok(meta.json.agents.find((a) => a.email === invEmail)?.status === 'active', '초대 수락 후 활성 상태');
ok(!('secrets' in meta.json.settings) && !('setup' in meta.json.settings), '설정 목록에 비밀값·복구 정보 없음');
const inv2 = await agent('POST', '/agents/invite', { email: `x${invEmail}`, name: '취소용', role: 'agent' });
const dup = await agent('POST', '/agents/invite', { email: 'mina@example.com' });
ok(dup.status === 409, '이미 활성 팀원은 다시 초대 안 됨');
const cancel = await agent('DELETE', `/agents/${encodeURIComponent('x' + invEmail)}`);
ok(inv2.status === 200 && cancel.status === 200 && !(await agent('GET', '/meta')).json.agents.some((a) => a.email === 'x' + invEmail), '초대 취소');

// 13) 태그
const tg = cA.json.ticket_id;
await agent('POST', `/tickets/${tg}/tags`, { add: ['vip', '긴급확인'] });
let dt = await agent('GET', `/tickets/${tg}`);
ok(JSON.parse(dt.json.ticket.labels).includes('긴급확인') && dt.json.events.some((e) => e.action === 'tags'), '티켓에 태그 추가 (새 태그 자동 생성) + 이력');
const byTag = await agent('GET', '/tickets?view=all&tag=vip');
ok(byTag.json.some((t) => t.id === tg), '태그로 목록 필터');
await agent('POST', '/tickets/bulk', { ids: [tg, ids[0]], patch: { add_tag: 'bug_report' } });
ok(JSON.parse((await agent('GET', `/tickets/${ids[0]}`)).json.ticket.labels).includes('bug_report'), '일괄 태그 붙이기');
await agent('DELETE', '/tags/긴급확인');
dt = await agent('GET', `/tickets/${tg}`);
ok(!JSON.parse(dt.json.ticket.labels).includes('긴급확인'), '태그 삭제 시 티켓에서도 빠짐');
const sysDel = await agent('DELETE', '/tags/auto_replied');
ok(sysDel.status === 400, '자동 태그는 삭제 불가');

// 14) 유저 필드
await agent('PUT', '/fields/vip_grade', { label: 'VIP 등급', type: 'select', options: ['Gold', 'Platinum'], source: 'custom', show_in_list: true });
await agent('POST', `/tickets/${tg}/user-fields`, { key: 'vip_grade', value: 'Platinum' });
await agent('POST', `/tickets/${tg}/user-fields`, { key: 'vip_grade', value: 'Diamond' });   // 선택지에 없는 값 → 비움
const lst = await agent('GET', '/tickets?view=all&tag=vip');
ok(JSON.parse(lst.json.find((t) => t.id === tg).contact_fields).vip_grade === undefined, '선택지에 없는 값은 저장 안 됨');
await agent('POST', `/tickets/${tg}/user-fields`, { key: 'vip_grade', value: 'Gold' });
const cA2 = await newTicket(tA, 'other', 'ja', '別件です');   // 같은 유저의 다음 문의에도 이어짐
await agent('PATCH', `/tickets/${tg}`, { status: 'solved' });
const cA3 = await newTicket(tA, 'other', 'ja', '別件です2');
const d3 = await agent('GET', `/tickets/${cA3.json.ticket_id}`);
ok(JSON.parse(d3.json.contact.fields).vip_grade === 'Gold', '상담사 입력 필드가 같은 유저의 다음 문의에도 이어짐');
const sysFieldDel = await agent('DELETE', '/fields/purchase_level');
ok(sysFieldDel.status === 400, '게임 값 필드는 삭제 불가 (숨김만)');

// 15) 앱 연동 (헬프쉬프트식): App ID + 유저 ID · 신원 확인(HMAC) · 비로그인 · 앱이 넘긴 값 → 유저 필드 자동 생성
const appR = await agent('POST', '/apps', { name: 'E2E Game' });
const app = appR.json;
ok(appR.status === 200 && /^app_[a-z0-9]+$/.test(app.id) && app.secret?.length >= 32 && app.verify === false, `앱 만들기 (${app.id})`);
const sess = await call('POST', '/cs/session', { app_id: app.id, user_id: 'player-42', user_name: 'Alice', user_email: 'alice@example.com' });
ok(sess.status === 200 && sess.json.token, '세션 (유저 ID 만, 신원 확인 꺼짐)');
const cZ = await call('POST', '/cs/tickets', { category: 'other', lang: 'en', answers: [{ id: 'detail', label: 'Details', value: 'Test' }],
  context: { app_version: '3.3.0', vip_rank: 'S', purchase_level: 9, metadata: { guild_id: 'g-7' }, breadcrumbs: ['opened shop', 'tapped buy'] } }, sess.json.token);
const dZ = await agent('GET', `/tickets/${cZ.json.ticket_id}`);
const aZ = JSON.parse(dZ.json.ticket.attrs || '{}');
ok(aZ.vip_rank === 'S' && Number(aZ.purchase_level) === 9 && aZ.guild_id === 'g-7', `앱이 넘긴 값 → 유저 필드 (vip_rank=${aZ.vip_rank}, purchase_level=${aZ.purchase_level}, guild_id=${aZ.guild_id})`);
ok(dZ.json.ticket.usn === 'player-42' && dZ.json.contact?.name === 'Alice', '유저 ID · 이름 표시');
const fl = await agent('GET', '/dev/overview');
ok(fl.json.fields.some((f) => f.key === 'guild_id'), '처음 보는 값 이름 → 유저 필드 자동 생성');
await agent('PUT', `/apps/${app.id}`, { verify: true });
const s401 = await call('POST', '/cs/session', { app_id: app.id, user_id: 'player-42' });
ok(s401.status === 401 && s401.json.reason === 'auth_token_not_provided', '신원 확인 켬 → 토큰 없으면 거부');
const sBad = await call('POST', '/cs/session', { app_id: app.id, user_id: 'player-42', user_auth_token: 'deadbeef' });
ok(sBad.status === 401 && sBad.json.reason === 'invalid_auth_token', '틀린 토큰 거부');
const hmac = (secret, uid) => crypto.createHmac('sha256', secret).update(uid).digest('hex');
const sGood = await call('POST', '/cs/session', { app_id: app.id, user_id: 'player-42', user_auth_token: hmac(app.secret, 'player-42') });
ok(sGood.status === 200 && sGood.json.token, '게임 서버 HMAC-SHA256(user_id) 토큰 통과');
const rot = await agent('POST', `/apps/${app.id}/secret`);
const sOld = await call('POST', '/cs/session', { app_id: app.id, user_id: 'player-42', user_auth_token: hmac(app.secret, 'player-42') });
ok(rot.json.secret && rot.json.secret !== app.secret && sOld.status === 401, '키 새로 만들기 → 옛 토큰 거부');
const an1 = await call('POST', '/cs/session', { app_id: app.id, device_id: 'device-abc-123' });
const an2 = await call('POST', '/cs/session', { app_id: app.id, device_id: 'device-abc-123' });
const anT1 = await newTicket(an1.json.token, 'other', 'ja', 'guest 1'), anT2 = await newTicket(an2.json.token, 'other', 'ja', 'guest 2');
const g1 = (await agent('GET', `/tickets/${anT1.json.ticket_id}`)).json.ticket, g2 = (await agent('GET', `/tickets/${anT2.json.ticket_id}`)).json.ticket;
ok(an1.status === 200 && g1.contact_id === g2.contact_id, '비로그인(기기 ID) 세션 — 같은 기기는 같은 유저');
const shortDev = await call('POST', '/cs/session', { app_id: app.id, device_id: 'x' });
const noApp = await call('POST', '/cs/session', { app_id: 'app_nope', user_id: '1' });
ok(shortDev.status === 400 && noApp.status === 404, '기기 ID 없음 400 · 모르는 App ID 404');
const forged = await call('POST', '/cs/tickets', { category: 'other', lang: 'ja', answers: [] }, 'eyJhbGciOiJIUzI1NiJ9.eyJjaWQiOjF9.x');
ok(forged.status === 401, '위조 세션 토큰 거부');
const devApp = (await agent('POST', '/apps', { name: 'E2E Game QA', game_env: 'dev' })).json;
const dS = await call('POST', '/cs/session', { app_id: devApp.id, user_id: 'player-42' });
const dT = await newTicket(dS.json.token, 'other', 'ja', 'qa');
const dTk = (await agent('GET', `/tickets/${dT.json.ticket_id}`)).json.ticket;
ok(dTk.game_env === 'dev' && dTk.contact_id !== dZ.json.ticket.contact_id, 'QA 앱 → game_env=dev, LIVE 와 다른 유저');
await agent('DELETE', `/apps/${devApp.id}`);
const apps = await agent('GET', '/apps');
ok(apps.json.length >= 1 && !apps.json.some((a) => a.id === devApp.id), '앱 목록 · 삭제');
const ov = await agent('GET', '/dev/overview');
ok(ov.json.environment === 'local' && Array.isArray(ov.json.apps) && ov.json.secrets.JWT_SECRET === undefined, '개발 탭: 앱 목록 · 환경 (공유 JWT 키 없음)');
const integ = await agent('PUT', '/dev/integration', { live: { push_event_name: 'CS Replied Test' } });
ok(integ.json.live.push_event_name === 'CS Replied Test' && integ.json.dev.push_provider === 'off', '게임 연동 설정 저장 (LIVE·QA 서버별)');
await agent('PUT', '/dev/integration', { live: { push_event_name: 'CS Replied' } });
const tt = await agent('POST', '/dev/test-ticket', { lang: 'zh-hant', category: 'game_error', text: '測試' });
ok(tt.status === 201 && tt.json.ticket_id, `개발 탭 테스트 문의 → #${tt.json.ticket_id}`);

// 15-2) QA 게임 서버: 같은 USN 이라도 LIVE 와 다른 유저, 티켓에 game_env=dev
const qaUsn = String(5300000 + Math.floor(Math.random() * 9999));
const qaTok = (await call('GET', `/dev/token?usn=${qaUsn}&game_env=dev`)).json.token;
const qa1 = await newTicket(qaTok, 'other', 'ja', 'QA テスト');
const liveTok2 = await userToken(qaUsn);
const lv1 = await newTicket(liveTok2, 'other', 'ja', 'LIVE テスト');
const qaD = (await agent('GET', `/tickets/${qa1.json.ticket_id}`)).json.ticket, lvD = (await agent('GET', `/tickets/${lv1.json.ticket_id}`)).json.ticket;
ok(qaD.game_env === 'dev' && lvD.game_env === 'live' && qaD.usn === qaUsn && qaD.contact_id !== lvD.contact_id, `QA 서버 구분 (USN ${qaUsn}, LIVE 와 다른 유저)`);
const qaList = await agent('GET', '/tickets?view=all&game_env=dev');
ok(qaList.json.every((t) => t.game_env === 'dev') && qaList.json.some((t) => t.id === qa1.json.ticket_id), '목록 게임 서버 필터 (QA)');

// 15-3) 기기 언어 → 담당 언어 · 태그 (화면 언어 lang 보다 우선)
// 여러 번 돌리면 같은 유형 문의가 쌓여 장애로 묶일 수 있어서(장애에 묶인 문의는 자동 배정 안 함) 남은 장애를 먼저 닫음
for (const x of (await agent('GET', '/tickets?view=incidents')).json) await agent('PATCH', `/tickets/${x.id}`, { status: 'closed' });
const loc = async (locale, sentLang) => { const r = await call('POST', '/cs/tickets', { category: 'game_question', lang: sentLang, answers: [{ label: '상세 내용', value: 'locale test' }], context: { locale } }, liveTok2);
  return (await agent('GET', `/tickets/${r.json.ticket_id}`)).json.ticket; };
const lHK = await loc('zh-Hant-HK', 'en'), lCN = await loc('zh-CN', 'zh-hant'), lJP = await loc('ja-JP', 'en'), lKR = await loc('ko_KR', 'ko');
ok(lHK.lang === 'zh-hant' && lCN.lang === 'zh-hans' && lJP.lang === 'ja' && lKR.lang === 'ko', `기기 언어로 담당 언어 (HK→번체, CN→간체, JP→ja, KR→ko)`);
ok(JSON.parse(lHK.labels).includes('zh-hant') && !JSON.parse(lHK.labels).includes('hk'), `담당 언어 태그 하나만 자동 (${lHK.labels})`);
ok(JSON.parse(lHK.attrs).country === 'HK' && JSON.parse(lJP.attrs).country === 'JP', `국가 필드는 기기 언어 지역으로 (HK·JP)`);
ok(lJP.assignee === 'mina@example.com', `일본어 기기 → 일본어 담당 배정 (${lJP.assignee})`);
ok(lJP.status === 'open', `배정되면 진행 중 (${lJP.status})`);
{ // 언어 태그를 바꾸면 담당 언어·배정도 바뀜
  await agent('POST', `/tickets/${lJP.id}/tags`, { add: ['zh-hant'] });
  let x = (await agent('GET', `/tickets/${lJP.id}`)).json.ticket, lb = JSON.parse(x.labels);
  ok(x.lang === 'zh-hant' && lb.includes('zh-hant') && !lb.includes('ja') && x.assignee === 'lin@example.com', `언어 태그 ja→zh-hant: 담당 언어 바뀌고 번체 담당에게 다시 배정 (${x.assignee})`);
  await agent('POST', `/tickets/${lJP.id}/tags`, { add: ['en'] });
  x = (await agent('GET', `/tickets/${lJP.id}`)).json.ticket;
  ok(x.lang === 'en' && x.assignee === 'lin@example.com', `영어 담당이 없으면 담당 언어만 바꾸고 원래 담당 유지 (${x.assignee})`);
}
{ // 기기 언어별 담당 세부 지정: 홍콩 → 그 외(en), 한국어 → 한국어(ko)
  await agent('PUT', '/settings', { locale_routing: JSON.stringify({ 'zh-hk': 'en', ko: 'ko' }) });
  const h = await loc('zh-Hant-HK', 'en'), k = await loc('ko-KR', 'en'), tw = await loc('zh-TW', 'en');
  ok(h.lang === 'en' && k.lang === 'ko' && tw.lang === 'zh-hant', `기기 언어별 담당 지정 (HK→${h.lang}, KR→${k.lang}, TW→${tw.lang})`);
  await agent('PUT', '/settings', { locale_routing: '{}' });
}
const lCN2 = await loc('zh-Hans-CN', 'en'), lKR2 = await loc('ko-KR', 'en');
ok(lCN2.lang === 'zh-hans' && JSON.parse(lCN2.labels).includes('zh-hans') && lKR2.lang === 'ko', `간체는 따로 (${lCN2.lang}), 한국어도 따로 (${lKR2.lang})`);

// 15-4) 티켓 뷰 조건 (Zendesk 식)
const vs = await agent('GET', '/views/all');
ok(vs.json.length >= 11 && vs.json.find((v) => v.key === 'mine')?.conditions.all.length === 2, `기본 뷰 ${vs.json.length}개 (조건으로 저장)`);
const nv = await agent('POST', '/views', { name: '테스트 QA 일본어', conditions: { all: [{ field: 'game_env', op: 'in', value: ['dev'] }], any: [{ field: 'lang', op: 'in', value: ['ja'] }, { field: 'tag', op: 'includes', value: ['ja'] }] } });
const nvList = await agent('GET', `/tickets?view=${nv.json.key}`);
ok(nv.status === 200 && nvList.json.length >= 1 && nvList.json.every((t) => t.game_env === 'dev' && t.lang === 'ja'), `새 뷰 조건으로 목록 (${nvList.json.length}건)`);
const pv = await agent('POST', '/views/preview', { conditions: { all: [{ field: 'game_env', op: 'in', value: ['dev'] }], any: [] } });
const vCount = (await agent('GET', '/views')).json.find((v) => v.key === nv.json.key);
ok(pv.json.count >= 1 && vCount?.count >= 1, `뷰 미리보기 건수 ${pv.json.count} · 왼쪽 건수 ${vCount?.count}`);
await agent('PUT', `/views/${nv.json.id}`, { active: false });
ok(!(await agent('GET', '/views')).json.some((v) => v.key === nv.json.key), '숨긴 뷰는 왼쪽 목록에서 빠짐');
await agent('DELETE', `/views/${nv.json.id}`);
// 15-5) 유저 필드 조건 (누적 결제 · 구매 레벨)
const pv2 = await agent('POST', '/views', { name: '테스트 고액 결제', conditions: { all: [{ field: 'uf:total_payment', op: 'gte', value: 10000 }, { field: 'uf:purchase_level', op: 'not_empty' }], any: [] } });
const hi = await agent('GET', `/tickets?view=${pv2.json.key}`);
ok(hi.json.length >= 1 && hi.json.every((t) => Number(JSON.parse(t.attrs).total_payment) >= 10000), `유저 필드 조건: 누적 결제 1만 이상 ${hi.json.length}건`);
await agent('PUT', `/views/${pv2.json.id}`, { conditions: { all: [{ field: 'uf:purchase_level', op: 'lte', value: 5 }], any: [] } });
const lo = await agent('GET', `/tickets?view=${pv2.json.key}`);
ok(lo.json.length >= 1 && lo.json.every((t) => Number(JSON.parse(t.attrs).purchase_level) <= 5), `유저 필드 조건: 구매 레벨 5 이하 ${lo.json.length}건`);
const inj = await agent('POST', '/views/preview', { conditions: { all: [{ field: "uf:x') OR 1=1 --", op: 'eq', value: 'a' }], any: [] } });
ok(inj.status === 200, '잘못된 필드 키는 무시 (SQL 주입 차단)');
await agent('DELETE', `/views/${pv2.json.id}`);

// 16) 답변 매크로 · 인사말/맺음말
const ms = await agent('GET', '/macros');
ok(ms.json.length >= 4 && JSON.parse(ms.json[0].bodies).ja, `기본 매크로 ${ms.json.length}개 (언어별 본문)`);
const nm = await agent('POST', '/macros', { name: '테스트 매크로', folder: '테스트', category: 'game_error', bodies: { ja: 'テスト {ticket}', en: 'Test {ticket}' }, status_after: 'solved', add_tags: ['bug_report'] });
ok(nm.status === 200 && nm.json.id, '매크로 추가');
const badM = await agent('POST', '/macros', { name: '빈 본문', bodies: {} });
ok(badM.status === 400, '본문 없는 매크로 거부');
await agent('POST', `/macros/${nm.json.id}/used`);
const all2 = await agent('GET', '/macros?all=1');
ok(all2.json.find((m) => m.id === nm.json.id)?.use_count === 1, '매크로 사용 횟수 기록');
await agent('PUT', `/macros/${nm.json.id}`, { name: '테스트 매크로', bodies: { ja: 'テスト' }, active: false });
ok(!(await agent('GET', '/macros')).json.some((m) => m.id === nm.json.id), '숨긴 매크로는 답장 칸 목록에서 빠짐');
await agent('DELETE', `/macros/${nm.json.id}`);
const rt = JSON.parse((await agent('GET', '/meta')).json.settings.reply_templates);
ok(rt.enabled && rt.greeting.ja.includes('{agent_name}') && rt.closing['zh-hant'], '인사말·맺음말 기본값 (언어별, {agent_name} 변수)');
rt.closing.ko = '감사합니다. 좋은 하루 보내세요!';
await agent('PUT', '/settings', { reply_templates: JSON.stringify(rt) });
ok(JSON.parse((await agent('GET', '/meta')).json.settings.reply_templates).closing.ko.includes('좋은 하루'), '인사말·맺음말 저장');

// 설정 내보내기/가져오기
{
  const ex = (await agent('GET', '/dev/config-export')).json;
  ok(ex.app === 'KDESK' && ex.kind === 'config' && Array.isArray(ex.sections.views) && !('integration' in ex.sections.settings), `설정 내보내기 (뷰 ${ex.sections.views?.length}개, 게임 연동 제외)`);
  const imp = (mode, dry) => agent('POST', '/dev/config-import', { file: ex, mode, dry_run: dry });
  ok((await imp('merge', true)).json.changes === 0, '같은 설정을 다시 가져오면 바뀌는 것 없음');
  await agent('PUT', '/tags/e2e_extra', { color: '#999' });
  const pv = (await imp('replace', true)).json;
  ok(pv.summary.tags.remove === 1 && pv.dry_run, '똑같이 맞추기 미리보기: 파일에 없는 태그 1개 삭제 예정 (아직 안 바뀜)');
  await imp('replace', false);
  ok((await imp('replace', true)).json.changes === 0, '가져온 뒤 다시 확인하면 차이 없음');
  ok((await agent('POST', '/dev/config-import', { file: { app: 'x' } })).status === 400, '잘못된 파일 거부');
}

// 먼저 보내기 (아웃바운드)
{
  const ou = String(8800000 + Math.floor(Math.random() * 99999));
  await agent('PUT', '/dev/integration', { link_from: 'https://event.example.com/', link_to: 'mygame://' });
  const r1 = (await agent('POST', '/outbound', { usns: ou, lang: 'ja', body: 'VIP特典です', button_label: '受け取る', button_url: 'https://event.example.com/Reward/x1' })).json;
  ok(r1.ok && r1.ticket_id && !r1.appended, '먼저 보내기: 문의 없던 유저에게 새 티켓');
  const ot = await userToken(ou);
  const th = (await call('GET', '/cs/thread', null, ot)).json;
  ok(th.ticket?.outbound && th.messages[0]?.buttons?.[0]?.url === 'mygame://Reward/x1' && !th.messages[0].body.includes('[['), '유저 화면: 메시지 + 리워드 딥링크 버튼 (주소 자동 변환)');
  ok((await call('GET', '/cs/unread?last_seen=0', null, ot)).json.unread === 1, '유저 배지: 안 읽은 답장 1');
  const r2 = (await agent('POST', '/outbound', { usns: ou, body: '追加のお知らせ' })).json;
  ok(r2.appended && r2.ticket_id === r1.ticket_id, '열린 대화가 있으면 이어서 보냄');
  const r3 = (await agent('POST', '/outbound', { usns: ou, body: '보상 지급 완료', no_reply: true })).json;
  ok(r3.ticket_id !== r1.ticket_id && (await agent('GET', `/tickets/${r3.ticket_id}`)).json.ticket?.status === 'solved', '답장 불필요: 새 티켓으로 보내고 바로 해결');
  ok((await call('GET', '/cs/thread', null, ot)).json.messages.some((m) => m.body === '보상 지급 완료'), '해결된 안내 메시지도 유저 화면에 보임');
  ok((await agent('POST', '/outbound', { usns: ou, body: 'x', button_label: 'a', button_url: 'javascript:alert(1)' })).status === 400, '위험한 버튼 링크 거부');
  ok((await agent('POST', '/outbound', { usns: '', body: 'x' })).status === 400, '유저 ID 없으면 거부');
}

// 답장 알림: FCM·APNs 직접 발송 (DRY RUN) · 푸시 토큰 등록 · 키 형식 확인 · 테스트 알림
{
  const pu = String(7700000 + Math.floor(Math.random() * 99999));
  const pt = await userToken(pu);
  const fcmTok = `e2e_fcm:${crypto.randomBytes(30).toString('base64url')}`, apnsTok = crypto.randomBytes(32).toString('hex');
  ok((await call('POST', '/cs/push-token', { token: 'short' }, pt)).status === 400, '짧은 푸시 토큰 거부');
  ok((await call('POST', '/cs/push-token', { token: 'zz'.repeat(32), provider: 'apns' }, pt)).status === 400, 'APNs 토큰은 hex 만');
  ok((await call('POST', '/cs/push-token', { token: fcmTok })).status === 401, '로그인 없이 토큰 등록 불가');
  const r1 = await call('POST', '/cs/push-token', { token: fcmTok, platform: 'android', app_version: '1.2.3' }, pt);
  const r2 = await call('POST', '/cs/push-token', { token: apnsTok }, pt);
  await call('POST', '/cs/push-token', { token: fcmTok, platform: 'android' }, pt);   // 같은 토큰 다시 → 한 줄 유지
  ok(r1.json.provider === 'fcm' && r2.json.provider === 'apns', `푸시 토큰 등록 (FCM · hex 는 자동으로 APNs)`);
  let ov2 = (await agent('GET', '/dev/overview')).json;
  ok(ov2.push_devices.some((d) => d.game_env === 'live' && d.provider === 'fcm') && ov2.push_devices.some((d) => d.provider === 'apns'), '개발 탭: 등록된 기기 수');
  ok((await agent('PUT', '/dev/integration', { live: { apns_bundle_id: 'com example' } })).status === 400, '잘못된 번들 ID 거부');
  await agent('PUT', '/dev/integration', { live: { push_provider: 'direct', push_dry_run: true, apns_bundle_id: 'com.example.game' } });
  const tk = await newTicket(pt, 'game_question', 'ja', 'push test');
  await agent('POST', `/tickets/${tk.json.ticket_id}/reply`, { body: '답변드려요' });
  await sleep(1500);
  ok((await agent('GET', `/tickets/${tk.json.ticket_id}`)).json.events.some((e) => e.action === 'push'), '답장 → FCM·APNs 직접 발송 작업 (DRY RUN)');
  const pr = (await agent('POST', '/dev/push-test', { usn: pu })).json;
  ok(pr.devices === 2 && pr.sent === 0 && pr.results.some((x) => x.error === 'fcm_not_configured') && pr.results.some((x) => x.error === 'apns_not_configured'), '테스트 알림: 키가 없으면 기기별로 이유 표시');
  ok((await agent('POST', '/dev/push-test', { usn: 'nobody_' + pu })).status === 404, '테스트 알림: 앱에 로그인한 적 없는 유저');
  ok((await agent('PUT', '/dev/secrets/FCM_SERVICE_ACCOUNT', { value: '{"project_id":"x"}' })).status === 400, 'FCM 서비스 계정 형식 확인');
  ok((await agent('PUT', '/dev/secrets/APNS_KEY', { value: 'not a key' })).status === 400 && (await agent('PUT', '/dev/secrets/APNS_KEY_ID', { value: 'abc' })).status === 400, 'APNs 키·키 ID 형식 확인');
  const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
  const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' });
  const okSa = (await agent('PUT', '/dev/secrets/FCM_SERVICE_ACCOUNT', { value: JSON.stringify({ type: 'service_account', project_id: 'demo', client_email: 'a@demo.iam.gserviceaccount.com', private_key: rsa }) })).status === 200;
  const okP8 = (await agent('PUT', '/dev/secrets/APNS_KEY', { value: ec.replace(/\n/g, '') })).status === 200;
  ok(okSa && okP8 && (await agent('GET', '/dev/overview')).json.secrets.FCM_SERVICE_ACCOUNT, '실제 형식의 서비스 계정 JSON · .p8 (줄바꿈 없어도) 저장');
  for (const k of ['FCM_SERVICE_ACCOUNT', 'APNS_KEY']) await agent('PUT', `/dev/secrets/${k}`, { value: '' });
  ok((await call('DELETE', '/cs/push-token', { token: fcmTok }, pt)).status === 200 && (await agent('POST', '/dev/push-test', { usn: pu })).json.devices === 1, '푸시 토큰 삭제 (로그아웃)');
  await agent('PUT', '/dev/integration', { live: { push_provider: 'webhook', push_webhook_url: 'https://example.com/kdesk-hook', push_dry_run: true } });
}

// 정리: 다음 실행에 영향 없도록 설정·장애 티켓 되돌림
await agent('PUT', '/agents/mina@example.com', { name: 'Mina', public_name: 'Mina', role: 'agent', langs: 'ja' });
await agent('PATCH', `/tickets/${inc}`, { status: 'closed' });

console.log(fails ? `\n${fails}개 실패` : '\n전부 통과');
process.exit(fails ? 1 : 0);

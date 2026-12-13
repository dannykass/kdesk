// K Desk cs/desk v2 (v2: 헬프쉬프트식 연동 — 앱 ID + 유저 ID 세션(/cs/session), 신원 확인 HMAC, 유저 속성 이름 기반·자동 필드, 영어/한국어 서버 문구) - 인게임 문의 처리 (Workers + D1 + KV/R2 + Queues)
// 문의 접수 · 대화 · AI 초안/자동 답장 · 답장 알림 · 첨부 · 문의 화면 설정 API
import crypto from 'node:crypto';
import { signJwt, verifyJwt, HttpError } from './jwt.mjs';
import { createAiDrafter, summarizeInquiries } from './ai.mjs';
import { createSettings, mergeUi, TEMPLATE_LANGS } from './settings.mjs';
import { createCleverTap } from './clevertap.mjs';
import { sendWebhook } from './webhook.mjs';
import { sendFcm, sendApns, parseServiceAccount } from './pushdirect.mjs';
import I18N_DEFAULTS from '../../public/i18n.json';
import KNOWLEDGE_DEFAULT from '../../knowledge/default.md';
import KNOWLEDGE_DEFAULT_KO from '../../knowledge/default.ko.md';
import { logEvent, updateTicket, getTicket, getSettings, now } from '../db';
import { autoAssign, checkIncident } from '../rules';
import { getIntegration, secretFor } from '../integration';
import { devAllowed } from '../envguard';
import { tr, uiLangOf, LANG_LABEL } from '../i18n';
import { setSecret, randomSecret } from '../secrets';

export { HttpError };

/** 설치 언어 (서버가 티켓에 쓰는 문구의 언어) */
const L = async (env) => uiLangOf(await getSettings(env));
const LANGS = new Set(['ja', 'zh-hant', 'zh-hans', 'en', 'ko']);
/** 기기 언어 → 언어 묶음. ja / zh-hant(TW·HK·MO 또는 Hant) / zh-hans(CN·SG·MY 또는 Hans) / ko / other
 *  문자 표기(Hant/Hans)가 있으면 그게 우선. 'zh' 만 오면(지역 없음) 번체로 봄. 판별 못 하면 null */
export function localeGroup(loc) {
  const v = String(loc || '').trim().toLowerCase().replace(/_/g, '-');
  if (!v) return null;
  if (/^ja(-|$)/.test(v)) return 'ja';
  if (/^ko(-|$)/.test(v)) return 'ko';
  if (/^zh(-|$)/.test(v) || /^(yue|cmn)(-|$)/.test(v)) {
    if (/(^|-)hant(-|$)/.test(v)) return 'zh-hant';
    if (/(^|-)hans(-|$)/.test(v)) return 'zh-hans';
    if (/(^|-)(tw|hk|mo)(-|$)/.test(v)) return 'zh-hant';
    if (/(^|-)(cn|sg|my)(-|$)/.test(v)) return 'zh-hans';
    return 'zh-hant';
  }
  return /^[a-z]{2,3}(-|$)/.test(v) ? 'other' : null;
}
/** 언어 묶음 → 담당 언어: 한국어 · 일본어 · 번체 · 간체는 각자, 나머지는 그 외(en) */
export function routeLang(group) {
  return ['ko', 'ja', 'zh-hant', 'zh-hans'].includes(group) ? group : 'en';
}
export const langFromLocale = (loc) => { const g = localeGroup(loc); return g ? routeLang(g) : null; };
/** 기기 언어 → 세부 항목 키 (설정 화면의 한 줄). zh 는 지역 > 표기 순으로, 나머지는 언어 코드. 판별 못 하면 null */
export function localeKey(loc) {
  const v = String(loc || '').trim().toLowerCase().replace(/_/g, '-');
  if (!v || !/^[a-z]{2,3}(-|$)/.test(v)) return null;
  const base = v.split('-')[0];
  if (base === 'zh' || base === 'yue' || base === 'cmn') {
    const m = v.match(/(^|-)(tw|hk|mo|cn|sg|my)(-|$)/);
    if (m) return 'zh-' + m[2];
    if (/(^|-)hant(-|$)/.test(v)) return 'zh-hant';
    if (/(^|-)hans(-|$)/.test(v)) return 'zh-hans';
    return 'zh';
  }
  return base;
}
// 기본 배정 (설정에 없으면): 한국어·일본어·번체·간체는 각자, 나머지는 그 외(en)
export const LOCALE_DEFAULTS = { ja: 'ja', 'zh-tw': 'zh-hant', 'zh-hk': 'zh-hant', 'zh-mo': 'zh-hant', 'zh-hant': 'zh-hant', zh: 'zh-hant',
  'zh-cn': 'zh-hans', 'zh-sg': 'zh-hans', 'zh-my': 'zh-hans', 'zh-hans': 'zh-hans', ko: 'ko', en: 'en', th: 'en', vi: 'en', id: 'en', other: 'en' };
export function routeLocale(loc, routing) {
  const k = localeKey(loc);
  if (!k) return null;
  const map = { ...LOCALE_DEFAULTS, ...(routing || {}) };
  const v = map[k] ?? map.other;
  return LANGS.has(v) ? v : 'en';
}
const AI_LINE = /^[ \t]*`?\/ai(?:\s|$)/im;
const plain = (s) => String(s ?? '').replace(/\*\*/g, '').replace(/\r/g, '').trim();
const parse = (s, d) => { if (s == null) return d; try { return JSON.parse(s) ?? d; } catch { return d; } };

export const settingsOf = (env) => createSettings(env, I18N_DEFAULTS);

async function knowledgeText(env) {
  const s = await getSettings(env);
  return (s.kb || '').trim() || (uiLangOf(s) === 'ko' ? KNOWLEDGE_DEFAULT_KO : KNOWLEDGE_DEFAULT);
}
/** 서비스 정보 (설치 마법사 · 설정 > 서비스 정보): 이름 · AI 에게 알려 줄 소개 · 채팅 화면 봇 이름 */
export async function brandOf(env) {
  const b = parse((await getSettings(env)).brand, {});
  return { name: String(b.name || 'K Desk'), about: String(b.about || ''), bot_name: String(b.bot_name || '') };
}
/** 게임 유저 ID 정리: 영문·숫자·_ @ . : - 만, 최대 64자 */
export const cleanUid = (x) => String(x ?? '').trim().replace(/[^\w@.:-]/g, '').slice(0, 64);
async function aiFor(env) {
  return createAiDrafter({ apiKey: env.ANTHROPIC_API_KEY, openaiKey: env.OPENAI_API_KEY, model: env.AI_MODEL, knowledgeText: await knowledgeText(env), product: await brandOf(env),
    noteLang: (await L(env)) === 'ko' ? 'Korean' : 'English' });
}

/* ───────── 저장 계층 ───────── */

async function findOrCreateContact(env, { identifier, usn = null, name = null, email = null, note = null, gameEnv = 'live' }) {
  let c = await env.DB.prepare('SELECT * FROM contacts WHERE identifier = ?').bind(identifier).first();
  if (!c) {
    await env.DB.prepare('INSERT INTO contacts (identifier, usn, name, email, note, game_env) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(identifier) DO NOTHING')
      .bind(identifier, usn, name || (usn ? `Player${usn}` : 'Guest'), email || null, note, gameEnv).run();
    c = await env.DB.prepare('SELECT * FROM contacts WHERE identifier = ?').bind(identifier).first();
  } else if (email && !c.email) {
    await env.DB.prepare('UPDATE contacts SET email = ? WHERE id = ?').bind(email, c.id).run();
    c.email = email;
  }
  return c;
}

// 게임 연동 유저 필드는 거의 안 바뀌므로 15초 캐시 (문의가 몰릴 때 DB 왕복 1번 절약)
let sysFieldsCache = null, sysFieldsAt = 0;
export const invalidateSysFields = () => { sysFieldsCache = null; };
async function systemFields(env) {
  if (sysFieldsCache && Date.now() - sysFieldsAt < 15000) return sysFieldsCache;
  sysFieldsCache = (await env.DB.prepare("SELECT * FROM user_fields WHERE source = 'system' ORDER BY sort").all()).results;
  sysFieldsAt = Date.now();
  return sysFieldsCache;
}

async function latestTicket(env, contactId) {
  return env.DB.prepare('SELECT * FROM tickets WHERE contact_id = ? AND is_incident = 0 ORDER BY id DESC LIMIT 1').bind(contactId).first();
}

// 첨부(base64, 최대 3개) → R2
async function storeAttachments(env, ticketId, list) {
  const out = [];
  for (const a of (Array.isArray(list) ? list : []).slice(0, 3)) {
    if (!a || !a.data || !a.filename) continue;
    const name = String(a.filename).replace(/[^\w.\-]/g, '_').slice(0, 100);
    const buf = Buffer.from(String(a.data), 'base64');
    if (!buf.length || buf.length > 10 * 1024 * 1024) continue;
    const key = `att/${ticketId}/${crypto.randomUUID()}-${name}`;
    await env.FILES.put(key, buf, { httpMetadata: { contentType: a.mime || 'image/jpeg' } });
    out.push({ key, name, mime: a.mime || 'image/jpeg', size: buf.length });
  }
  return out;
}

/**
 * 메시지 추가 (유저·상담사·AI 공통). 티켓 상태·통계 갱신 + 후속 작업(AI 초안, 푸시, /ai 수정) 큐 등록
 * opts: { sender, agentId, actor, body, internal, kind, refId, attachments, statusAfter }
 */
export async function insertMessage(env, ticketId, opts) {
  const t = opts.ticket || await getTicket(env, ticketId);   // 방금 읽은 티켓이 있으면 다시 읽지 않음
  if (!t) throw new HttpError(404, 'ticket_not_found');
  const { sender, agentId = null, body, internal = false, kind = null, refId = null, attachments = null } = opts;
  const actor = opts.actor || (sender === 'user' ? 'user' : sender);
  const ts = now();
  const ins = env.DB.prepare(
    `INSERT INTO messages (ticket_id, sender, agent_id, kind, ref_id, body, internal, attachments)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id`,
  ).bind(ticketId, sender, agentId, kind, refId, String(body ?? ''), internal ? 1 : 0,
    attachments && attachments.length ? JSON.stringify(attachments) : null);
  const userMsg = sender === 'user' && !internal;
  // 유저 메시지는 메시지 추가 + 티켓 시각 갱신을 한 번에
  const rs = userMsg
    ? await env.DB.batch([ins, env.DB.prepare('UPDATE tickets SET last_user_msg_at = ?, updated_at = ? WHERE id = ?').bind(ts, ts, ticketId)])
    : [await ins.all()];
  const m = rs[0].results?.[0];
  if (!m) return null; // 같은 참고 메시지에 대한 AI 메모·초안 중복 → 건너뜀

  if (userMsg) {
    if (t.status === 'pending_user' || t.status === 'solved') await updateTicket(env, ticketId, 'user', { status: 'open' });   // 해결된 문의도 유저가 답하면 다시 진행 중
    const S = await settingsOf(env).load();
    const txt = plain(body);
    const attachmentOnly = (attachments || []).length && (!txt || txt === '(첨부파일)');
    if (S.aiDraft && !attachmentOnly) await env.JOBS.send({ type: 'ai_draft', ticket_id: ticketId, message_id: m.id });
  } else if ((sender === 'agent' || sender === 'ai') && !internal) {
    await env.DB.prepare(
      `UPDATE tickets SET last_agent_msg_at = ?, last_reply_by = ?, updated_at = ?, first_response_at = COALESCE(first_response_at, ?) WHERE id = ?`,
    ).bind(ts, sender, ts, ts, ticketId).run();
    const next = opts.statusAfter || (t.status === 'new' || t.status === 'open' ? 'pending_user' : t.status);
    if (next !== t.status) await updateTicket(env, ticketId, actor, { status: next });
    await logEvent(env, ticketId, actor, 'replied', null, { message_id: m.id, sender });
    await env.JOBS.send({ type: 'push', message_id: m.id });
  } else if (internal && sender === 'agent') {
    await logEvent(env, ticketId, actor, 'note', null, { message_id: m.id });
    if (AI_LINE.test(plain(body).replace(/`/g, ''))) await env.JOBS.send({ type: 'ai_revise', ticket_id: ticketId, message_id: m.id });
  }
  return m.id;
}

async function addLabels(env, ticketId, add) {
  const t = await getTicket(env, ticketId);
  const set = new Set(parse(t.labels, []));
  for (const l of add) set.add(l);
  await env.DB.prepare('UPDATE tickets SET labels = ? WHERE id = ?').bind(JSON.stringify([...set]), ticketId).run();
}

/* ───────── 문의 화면 지원 ───────── */

async function agentNameOf(env, t) {
  // 담당자의 앱 표시 이름 → 없으면 사내 이름. 담당자가 없으면 빈 값 (채팅 화면이 언어별 '고객센터' 표기)
  const a = t.assignee ? await env.DB.prepare('SELECT public_name, name FROM agents WHERE email = ?').bind(t.assignee).first() : null;
  return a?.public_name || a?.name || '';
}

async function thread(env, contactId) {
  const t = await latestTicket(env, contactId);
  if (!t) return { ticket: null, messages: [] };
  const { results } = await env.DB.prepare('SELECT * FROM messages WHERE ticket_id = ? AND internal = 0 ORDER BY id').bind(t.id).all();
  const messages = results.map((m) => ({
    id: m.id,
    from: m.sender === 'user' ? 'me' : 'agent',
    ...splitButtons(plain(m.body)),
    created_at: new Date(m.created_at * 1000).toISOString(),
    attachments: parse(m.attachments, []).map((x) => x.name),
    ...(m.kind === 'form' && m.meta ? { form: parse(m.meta, {}).form || null } : {}),
  }));
  const closed = t.status === 'closed';   // 해결은 대화 유지, 종료만 새 문의로
  return { ticket: { id: t.id, number: t.id, state: t.status, closed, outbound: t.channel === 'outbound', agent_name: await agentNameOf(env, t) }, messages };
}

/* ───────── 먼저 보내기 (아웃바운드, v19) ───────── */

// 메시지 끝의 [[button:문구|주소]] 줄 → 채팅 화면 버튼 (상담사 앱에는 그대로 보임)
const BUTTON_RE = /^\[\[button:([^|\]]{1,40})\|([^\]\s]{4,500})\]\]$/;
function splitButtons(text) {
  const buttons = [], lines = [];
  for (const line of String(text).split('\n')) {
    const mt = line.trim().match(BUTTON_RE);
    if (mt) buttons.push({ label: mt[1].trim(), url: mt[2] }); else lines.push(line);
  }
  return { body: lines.join('\n').trim(), ...(buttons.length ? { buttons } : {}) };
}
// 버튼 주소 바꾸기 (개발 탭 > 게임 연동 > 링크 바꾸기): 정해 둔 웹 주소로 시작하면 앱 딥링크로
//   예) https://event.example.com/Reward/1 → mygame://Reward/1
export function toGameLink(url, env) {
  const u = String(url || '').trim();
  const web = String(env.LINK_FROM || ''), app = String(env.LINK_TO || '');
  return web && app && u.toLowerCase().startsWith(web.toLowerCase()) ? app + u.slice(web.length) : u;
}

/** 유저 한 명에게 먼저 메시지 보내기. 열린 문의가 있으면 그 대화에 이어서, 없으면 새 티켓(channel=outbound).
 *  o: { usn, ge, lang, body, buttonLabel, buttonUrl, noReply, agent:{id,email}, key } → { ticket_id, message_id, appended } */
export async function sendOutbound(env, o) {
  const usn = cleanUid(o.usn);
  if (!usn) throw new HttpError(400, 'invalid_usn');
  const ge = o.ge === 'dev' ? 'dev' : 'live';
  if (o.key) {   // 여러 명 발송은 큐가 다시 시도해도 두 번 가지 않게
    const dup = await env.DB.prepare("SELECT ticket_id FROM ticket_events WHERE action = 'outbound' AND after_val = ? LIMIT 1").bind(o.key).first();
    if (dup) return { ticket_id: dup.ticket_id, skipped: true };
  }
  let body = String(o.body || '').trim().slice(0, 4000);
  if (!body) throw new HttpError(400, 'body_required');
  const url = toGameLink(o.buttonUrl, env);
  if (url) {
    if (!/^(https?:\/\/|[a-z][a-z0-9+.-]*:\/\/)\S+$/i.test(url)) throw new HttpError(400, 'invalid_button_url');
    body += `\n[[button:${String(o.buttonLabel || 'OK').replace(/[|\]\n]/g, ' ').trim().slice(0, 40) || 'OK'}|${url}]]`;
  }
  const lang = TEMPLATE_LANGS.includes(o.lang) ? o.lang : null;
  const c = await findOrCreateContact(env, { identifier: contactKey(usn, ge), usn, gameEnv: ge });
  const last = await latestTicket(env, c.id);
  const lastOpen = last && !['solved', 'closed'].includes(last.status);
  const lg = await L(env);
  let t, appended = false;
  if (lastOpen && !o.noReply) { t = last; appended = true; }
  else {
    const tl = lang || last?.lang || 'en';
    t = await env.DB.prepare(
      `INSERT INTO tickets (contact_id, usn, channel, lang, subject, category, labels, game_env, assignee, status)
       VALUES (?, ?, 'outbound', ?, ?, 'outbound', ?, ?, ?, 'open') RETURNING *`,
    ).bind(c.id, usn, tl, `${tr(lg, 'outbound_subject')}${plain(o.body).replace(/\s+/g, ' ').slice(0, 60)}`, JSON.stringify(['outbound', tl]), ge, o.agent.email).first();
    await env.DB.batch([
      env.DB.prepare('INSERT INTO ticket_events (ticket_id, actor, action, before_val, after_val) VALUES (?, ?, ?, NULL, ?)').bind(t.id, o.agent.email, 'created', JSON.stringify({ channel: 'outbound', lang: tl })),
      env.DB.prepare("INSERT INTO categories (code, name_ko, sort) VALUES ('outbound', ?, 98) ON CONFLICT(code) DO NOTHING").bind(tr(lg, 'outbound_cat')),
      env.DB.prepare("INSERT INTO tags (name, color, description, system) VALUES ('outbound', '#8e8c99', ?, 1) ON CONFLICT(name) DO NOTHING").bind(tr(lg, 'outbound_tag')),
    ]);
  }
  const mid = await insertMessage(env, t.id, { sender: 'agent', agentId: o.agent.id || null, actor: o.agent.email, body, ticket: t, kind: 'outbound',
    statusAfter: o.noReply && !appended ? 'solved' : 'pending_user' });
  await logEvent(env, t.id, o.agent.email, 'outbound', null, o.key || `msg:${mid}`);
  return { ticket_id: t.id, message_id: mid, appended };
}

function formHelpers(S) {
  const formCats = () => S.form.categories;
  const findCat = (id) => formCats().find((c) => c.id === id);
  const catName = (id, lang) => { const c = findCat(id); return c ? (c.name[lang] || c.name.en || c.name.ko || id) : id; };
  const categoryEnMap = () => Object.fromEntries(formCats().map((c) => [c.id, c.name.en || c.name.ko || c.id]));
  const fillVars = (text, { ticket, category, lang }) => String(text).replace(/\{ticket\}/g, String(ticket)).replace(/\{category\}/g, catName(category, lang));
  return { formCats, findCat, catName, categoryEnMap, fillVars };
}
const countryOf = (loc) => { const m = String(loc || '').replace(/_/g, '-').match(/-([A-Za-z]{2}|\d{3})(?:-|$)/); return m ? m[1].toUpperCase() : ''; };
// 고정 인사말·맺음말 (상담사 앱 설정 > 답변 템플릿). 꺼져 있거나 둘 다 비면 null
async function replyFrame(env, t, lang, H) {
  const R = parse((await getSettings(env)).reply_templates, {});
  if (R.enabled === false) return null;
  const pick = (m) => { m = m || {}; return m[lang] || m.en || m.ko || Object.values(m)[0] || ''; };
  const vars = { agent_name: await agentNameOf(env, t), usn: t.usn || '', user_id: t.usn || '', ticket: String(t.id), category: H ? H.catName(t.category, lang) : (t.category || ''), service: (await brandOf(env)).name };
  const fill = (x) => String(x).replace(/\{(agent_name|usn|user_id|ticket|category|service)\}/g, (_, k) => vars[k] ?? '');
  const g = fill(pick(R.greeting)).trim(), c = fill(pick(R.closing)).trim();
  return g || c ? { g, c, wrap: (body) => [g, String(body).trim(), c].filter(Boolean).join('\n\n') } : null;
}
// 리포트 '주요 문의 요약' — 기간·언어의 문의(최대 300건, 장애 티켓은 묶인 건수와 함께)를 AI 로 주제별 요약. 같은 조건은 10분 캐시
const summaryCache = new Map();
export async function reportSummary(env, { since, until, lang, label }) {
  const key = `${since}:${until}:${lang || ''}`, hit = summaryCache.get(key);
  if (hit && Date.now() - hit.at < 600000) return { ...hit.v, cached: true };
  const { results } = await env.DB.prepare(
    `SELECT t.id, t.category, t.lang, t.subject, t.is_incident,
       (SELECT body FROM messages m WHERE m.ticket_id = t.id AND m.sender = 'user' ORDER BY m.id LIMIT 1) AS first_msg,
       (SELECT COUNT(*) FROM tickets c WHERE c.incident_id = t.id) AS linked
     FROM tickets t WHERE t.created_at >= ? AND t.created_at < ? ${lang ? 'AND t.lang = ?' : ''} AND t.incident_id IS NULL
     ORDER BY t.id DESC LIMIT 300`).bind(...[since, until, ...(lang ? [lang] : [])]).all();
  if (!results.length) return { overview: tr(await L(env), 'no_inquiries'), topics: [], noise: 0, total: 0 };
  const detail = (b) => { const m = String(b || '').match(/(?:상세 내용|Issue Details|内容|詳細)[^:：]*[:：]\s*([^\n]+)/); return m ? m[1] : String(b || '').replace(/\[[^\]]*\]|■[^\n]*/g, ' ').slice(0, 300); };
  const items = results.map((r) => ({ id: r.id, category: r.category, lang: r.lang, text: r.is_incident ? `[장애 · 묶인 문의 ${r.linked}건] ${r.subject || ''}` : `${(r.subject || '').split(' · ')[0]} — ${detail(r.first_msg) || r.subject || ''}` }));
  const v = { ...(await summarizeInquiries({ apiKey: env.ANTHROPIC_API_KEY, openaiKey: env.OPENAI_API_KEY, model: env.AI_MODEL, items, periodLabel: label, product: await brandOf(env), noteLang: (await L(env)) === 'ko' ? 'Korean' : 'English' })), total: results.length, at: Math.floor(Date.now() / 1000) };
  summaryCache.set(key, { at: Date.now(), v });
  return v;
}
const autoLabel = (id) => (id === 'unclear' ? 'unclear_content' : id);

async function createTicket(env, user, body) {
  const S = await settingsOf(env).load();
  const H = formHelpers(S);
  const lg = await L(env);
  const asked = S.categoryAliases?.[body.category] || body.category;   // 태그명을 바꾼 유형은 옛 이름도 받음
  const category = H.findCat(asked) ? asked : (H.findCat('other') ? 'other' : H.formCats()[0].id);
  const nz = (v) => v != null && String(v).trim() !== '';
  // 앱이 넘긴 값(SDK SetUserAttributes · 기기 정보) → 유저 필드. 처음 보는 이름은 유저 필드를 자동으로 만듦 (최대 30개)
  let sysFields = await systemFields(env);
  const ctxRaw = { ...(body.context || {}) };
  if (ctxRaw.metadata && typeof ctxRaw.metadata === 'object') Object.assign(ctxRaw, ctxRaw.metadata);   // ShowConversation 의 metadata 도 같은 방식
  const crumbs = Array.isArray(ctxRaw.breadcrumbs) ? ctxRaw.breadcrumbs.map((x) => String(x).slice(0, 200)).slice(-30) : [];
  const RESERVED = new Set(['lang', 'entry_source', 'entry_category', 'entry_note', 'sdk_version', 'metadata', 'breadcrumbs', 'tags']);
  const ctxIn = Object.fromEntries(Object.entries(ctxRaw).filter(([k, v]) => !RESERVED.has(k) && nz(v) && typeof v !== 'object'));
  for (const k of ['entry_source', 'entry_note', 'sdk_version', 'lang']) if (nz(ctxRaw[k]) && typeof ctxRaw[k] !== 'object') ctxIn[k] = ctxRaw[k];
  const known = new Set(sysFields.map((f) => f.client_key || f.key));
  const fresh = Object.keys(ctxIn).filter((k) => !known.has(k) && !RESERVED.has(k) && !['entry_source', 'entry_note', 'sdk_version', 'lang', 'locale'].includes(k) && /^[a-z][a-z0-9_]{1,29}$/.test(k));
  const count = sysFields.length;
  const add = fresh.slice(0, Math.max(0, 60 - count));
  if (add.length) {
    await env.DB.batch(add.map((k, i) => env.DB.prepare(`INSERT INTO user_fields (key, label, type, source, sort, client_key) VALUES (?, ?, ?, 'system', ?, ?) ON CONFLICT(key) DO NOTHING`)
      .bind(k, k, Number.isFinite(Number(ctxIn[k])) && typeof ctxIn[k] !== 'boolean' && String(ctxIn[k]).trim() !== '' ? 'number' : 'text', 100 + i, k)));
    sysFieldsCache = null; sysFields = await systemFields(env);
  }
  const vals = {};
  for (const f of sysFields) { const ck = f.client_key || f.key; if (nz(ctxIn[ck])) vals[f.key] = ctxIn[ck]; }
  if (!nz(vals.device_locale) && nz(ctxIn.lang)) vals.device_locale = ctxIn.lang;
  if (nz(user.deviceId)) vals.device_id = user.deviceId;
  if (vals.platform) vals.platform = String(vals.platform).toLowerCase();
  const rawLocale = String(vals.device_locale || '').trim().replace(/_/g, '-');
  vals.device_locale = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$/.test(rawLocale) ? rawLocale.slice(0, 35) : '';
  // 국가 필드 — 앱이 안 주면 기기 언어의 지역(ja-JP → JP, zh-Hant-HK → HK)으로 채움
  if (!nz(vals.country)) { const cc = countryOf(vals.device_locale); if (/^[A-Z]{2}$/.test(cc)) vals.country = cc; }
  // 담당 언어: 기기 언어가 우선 (화면 언어 lang 은 기기 언어가 없을 때만)
  const routing = parse((await getSettings(env)).locale_routing, {});   // 설정 > 에이전트 > 기기 언어별 담당
  const lang = routeLocale(vals.device_locale, routing) || (LANGS.has(body.lang) ? routeLocale(body.lang, routing) || 'en' : 'en');
  const answers = (Array.isArray(body.answers) ? body.answers.slice(0, 20) : []).map((a) => ({ id: String(a?.id || '').slice(0, 30), label: String(a?.label || a?.id || '').slice(0, 60), value: a?.value }));
  const typedEmail = String(body.email || '').trim().slice(0, 200);
  const providedEmail = !user.anonymous && !user.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typedEmail) ? typedEmail : '';

  // 접수 양식: 상담사가 읽는 "항목 : 값" 글 (설치 언어) + 원본 값(meta) — 채팅 화면은 meta 로 유저 언어 표시
  const has = (v) => v != null && String(v).trim() !== '';
  const clean = (v) => String(v).replace(/\r/g, '').replace(/\n+/g, ' / ').slice(0, 1000);
  const section = (title, rows) => {
    const r = rows.filter(([, v]) => has(v));
    return r.length ? `\n\n■ ${title}\n` + r.map(([k, v]) => `${clean(k)} : ${clean(v)}`).join('\n') : '';
  };
  const DEVICE_KEYS = ['usn', 'email', 'device_locale', 'device_model', 'os_version', 'app_version', 'device_id', 'platform'];
  const t_ = (k) => tr(lg, k);
  const content = t_('form_title')
    + section(t_('sec_inquiry'), [[t_('category'), H.catName(category, lg)], ...answers.map((a) => [a.label, a.value])])
    + section(t_('sec_user'), [
      [t_('user_id'), user.usn || t_('anonymous')],
      [t_('language'), LANG_LABEL[lg][lang] || lang], [t_('device_locale'), vals.device_locale], [t_('device'), vals.device_model], [t_('os'), vals.os_version],
      [t_('app_version'), vals.app_version], [t_('device_id'), vals.device_id],
      [t_('email'), user.anonymous ? user.email : providedEmail],
    ])
    + section(t_('sec_entry'), [[t_('entry_source'), ctxIn.entry_source], [t_('note'), ctxIn.entry_note], [t_('sdk'), ctxIn.sdk_version]])
    + section(t_('sec_ref'), sysFields.filter((f) => !DEVICE_KEYS.includes(f.key)).map((f) => [f.label, vals[f.key]]))
    + (crumbs.length ? `\n\n■ ${t_('sec_crumbs')}\n` + crumbs.map((c) => `- ${clean(c)}`).join('\n') : '');
  const meta = { form: { category, answers: answers.filter((a) => has(a.value)).map((a) => ({ id: a.id, value: clean(a.value) })), email: providedEmail || (user.anonymous ? user.email : '') } };

  const attrs = {};
  for (const f of sysFields) {
    if (f.key === 'usn' || f.key === 'email' || !has(vals[f.key])) continue;
    if (f.type === 'number') { if (Number.isFinite(Number(vals[f.key]))) attrs[f.key] = Number(vals[f.key]); }
    else attrs[f.key] = String(vals[f.key]).trim().slice(0, 200);
  }
  if (attrs.platform && !['android', 'ios', 'web'].includes(attrs.platform)) delete attrs.platform;
  if (has(ctxIn.entry_source)) attrs.entry_source = String(ctxIn.entry_source).slice(0, 60);
  if (has(ctxIn.sdk_version)) attrs.sdk_version = String(ctxIn.sdk_version).slice(0, 20);
  const firstAnswer = answers.find((a) => has(a.value) && String(a.value).length > 3)?.value;
  // SDK 태그 + 담당 언어 태그
  const tagsIn = Array.isArray(body.tags) ? body.tags : Array.isArray(ctxRaw.tags) ? ctxRaw.tags : [];
  const sdkTags = tagsIn.map((x) => String(x).trim().replace(/\s+/g, '_')).filter((x) => /^[\p{L}\p{N}_-]{1,30}$/u.test(x)).slice(0, 10);
  const autoTags = [lang];
  const labels = [...new Set([...autoTags, ...sdkTags])];
  const t = await env.DB.prepare(
    `INSERT INTO tickets (contact_id, usn, email, channel, lang, subject, category, attrs, labels, game_env, last_user_msg_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, unixepoch()) RETURNING *`,
  ).bind(user.contactId, user.usn || null, user.email || providedEmail || null,
    user.anonymous ? 'anon' : 'webview', lang, `${H.catName(category, lg)}${firstAnswer ? ' · ' + clean(firstAnswer).slice(0, 60) : ''}`,
    category, JSON.stringify(attrs), JSON.stringify(labels), user.gameEnv === 'dev' ? 'dev' : 'live').first();

  // 분류·태그 등록, 이력, 첫 메시지(접수 양식)를 DB 왕복 한 번에
  const atts = await storeAttachments(env, t.id, body.attachments);
  const tagIns = (name, desc) => env.DB.prepare("INSERT INTO tags (name, color, description, system) VALUES (?, '#8e8c99', ?, 1) ON CONFLICT(name) DO NOTHING").bind(name, desc);
  const rs = await env.DB.batch([
    env.DB.prepare(`INSERT INTO messages (ticket_id, sender, kind, body, internal, attachments, meta) VALUES (?, 'user', 'form', ?, 0, ?, ?) RETURNING id`)
      .bind(t.id, content, atts.length ? JSON.stringify(atts) : null, JSON.stringify(meta)),
    env.DB.prepare('INSERT INTO ticket_events (ticket_id, actor, action, before_val, after_val) VALUES (?, ?, ?, NULL, ?)')
      .bind(t.id, 'user', 'created', JSON.stringify({ channel: t.channel, category, lang })),
    env.DB.prepare('INSERT INTO categories (code, name_ko, sort) VALUES (?, ?, 99) ON CONFLICT(code) DO NOTHING').bind(category, H.catName(category, lg)),
    tagIns(autoTags[0], t_('lang_tag_desc')),
    ...sdkTags.map((x) => env.DB.prepare('INSERT INTO tags (name) VALUES (?) ON CONFLICT(name) DO NOTHING').bind(x)),
  ]);
  const formMsgId = rs[0].results?.[0]?.id;
  if (formMsgId && S.aiDraft) await env.JOBS.send({ type: 'ai_draft', ticket_id: t.id, message_id: formMsgId });
  if (providedEmail) await env.DB.prepare('UPDATE contacts SET email = ? WHERE id = ? AND email IS NULL').bind(providedEmail, user.contactId).run();

  const incidentId = await checkIncident(env, t);
  if (!incidentId) await autoAssign(env, t);

  // 문의 유형 지정형 자동 답장 (고정 문구, 해당 언어 문구가 없으면 영어 → 한국어)
  const AR = S.autoReply;
  const rule = AR.enabled ? AR.rules.find((r) => r.enabled && r.trigger === 'category' && r.category === category) : null;
  const raw = rule ? String(rule.templates[lang] || rule.templates.en || rule.templates.ko || '').trim() : '';
  if (raw) {
    await insertMessage(env, t.id, { sender: 'ai', body: H.fillVars(raw, { ticket: t.id, category, lang }), kind: 'ai_auto' });
    await addLabels(env, t.id, ['auto_replied', autoLabel(rule.id)]);
    await insertMessage(env, t.id, { sender: 'ai', internal: true, kind: 'ai_memo', body: tr(lg, 'ai_cat_auto', { name: rule.name, lang }) });
  }
  return { ticket_id: t.id, number: t.id };
}

async function addUserMessage(env, user, body) {
  const id = Number(body.ticket_id);
  const text = String(body.body || '').trim();
  if (!id || (!text && !(body.attachments || []).length)) throw new HttpError(400, 'invalid_request');
  const t = await getTicket(env, id);
  if (!t || Number(t.contact_id) !== Number(user.contactId)) throw new HttpError(404, 'ticket_not_found');
  if (t.status === 'closed') throw new HttpError(409, 'ticket_closed');   // 해결된 문의는 답하면 다시 열림
  const atts = await storeAttachments(env, id, body.attachments);
  await insertMessage(env, id, { sender: 'user', body: text || '(첨부파일)', attachments: atts, ticket: t });
  return { ok: true };
}

/* ───────── 큐 작업 ───────── */

const usageLine = (x, started) => `${x.model} · ${((Date.now() - started) / 1000).toFixed(1)}s · tokens ${x.usage.input_tokens || 0}/${x.usage.output_tokens || 0}`;
const ticketInfo = (t) => {
  const a = parse(t.attrs, {});
  return { id: t.id, number: t.id, game_lang: t.lang, inquiry_category: t.category, device_locale: a.device_locale, platform: a.platform, usn: t.usn };
};
const aiMessages = (list) => list.map((m) => ({ from: m.sender === 'user' ? 'customer' : 'agent', text: plain(m.body) }));

export async function aiDraftJob(env, ticketId, messageId, force = false) {
  const t = await getTicket(env, ticketId);
  if (!t) return;
  const { results: msgs } = await env.DB.prepare('SELECT * FROM messages WHERE ticket_id = ? ORDER BY id').bind(ticketId).all();
  const target = msgs.find((m) => m.id === messageId);
  if (!target || target.sender !== 'user' || target.internal) return;
  // 상담원이 누른 초안(force): 그 유저 메시지 뒤에 이미 초안이 있으면 건너뜀. 자동: 이미 처리한 메시지면 건너뜀 (큐 재시도 대비)
  if (force ? msgs.some((m) => m.id > messageId && m.kind === 'ai_draft') : msgs.some((m) => m.ref_id === messageId)) return;
  const S = await settingsOf(env).load();
  if (!S.aiDraft) return;
  const lg = await L(env);
  const manual = S.aiDraftMode !== 'auto';
  const ref = force ? null : messageId;   // 상담원 요청 초안은 메시지와 묶지 않음 (같은 메시지에 자동 판단 메모가 이미 있을 수 있음)
  const H = formHelpers(S);
  const ai = await aiFor(env);
  const AR = S.autoReply;
  const started = Date.now();
  // 자동 발송 스위치가 꺼져 있으면 '자동 발송' 지침만 빠지고, 초안만·답장 안 함 지침은 그대로 판단
  const activeRules = AR.rules.filter((r) => r.enabled && r.trigger === 'ai' && (AR.enabled || r.action !== 'send'));
  const convo = aiMessages(msgs.filter((m) => !m.internal && m.id <= target.id));
  // 고정 문구로 자동 발송하는 지침(또는 답장 안 함 지침)이 있으면 판단만 먼저 — 해당하면 비싼 초안 작성 호출을 건너뜀
  const tplFor = (r, l) => String(r.templates?.[l] || '').trim();
  const cheapRules = activeRules.filter((r) => (r.action === 'send' && r.useTemplate && AR.enabled) || r.action === 'none' || (manual && r.action === 'draft'));
  if (!force && cheapRules.length && !t.incident_id) {
    try {
      const c = await ai.classify({ ticket: ticketInfo(t), messages: convo, rules: activeRules, model: env.AI_CLASSIFY_MODEL || 'claude-haiku-5-5' });
      const r = c.autoClass ? cheapRules.find((x) => x.id === c.autoClass) : null;
      const tl = r ? (tplFor(r, c.replyLang) ? c.replyLang : tplFor(r, t.lang) && c.replyLang === t.lang ? t.lang : '') : '';
      if (r && r.action === 'none') {
        await addLabels(env, ticketId, [autoLabel(r.id), ...(r.tags || [])]);
        if (r.priority && r.priority !== t.priority) await updateTicket(env, ticketId, 'ai', { priority: r.priority });
        await insertMessage(env, ticketId, { sender: 'ai', internal: true, kind: 'ai_memo', refId: messageId,
          body: `${tr(lg, 'ai_rule_applied_none', { name: r.name || r.id })}\n${usageLine(c, started)}` });
        return;
      }
      if (r && r.action === 'send' && !c.needsHuman && tl) {
        await addLabels(env, ticketId, [autoLabel(r.id), 'auto_replied', ...(r.tags || [])]);
        if (r.priority && r.priority !== t.priority) await updateTicket(env, ticketId, 'ai', { priority: r.priority });
        await insertMessage(env, ticketId, { sender: 'ai', refId: messageId, kind: 'ai_auto', body: H.fillVars(tplFor(r, tl), { ticket: ticketId, category: t.category, lang: tl }) });
        await insertMessage(env, ticketId, { sender: 'ai', internal: true, kind: 'ai_memo', refId: messageId,
          body: `${tr(lg, 'ai_auto_sent_tpl', { name: r.name || r.id, lang: LANG_LABEL[lg][tl] || tl })}\n${usageLine(c, started)}` });
        return;
      }
      if (manual) {   // 초안은 상담원이 필요할 때 버튼으로. '초안만' 지침에 해당하면 태그·우선순위만 붙이고 알려 둠
        if (r && r.action === 'draft') {
          await addLabels(env, ticketId, [autoLabel(r.id), ...(r.tags || [])]);
          if (r.priority && r.priority !== t.priority) await updateTicket(env, ticketId, 'ai', { priority: r.priority });
          await insertMessage(env, ticketId, { sender: 'ai', internal: true, kind: 'ai_memo', refId: messageId,
            body: `${tr(lg, 'ai_rule_draft_hint', { name: r.name || r.id })}\n${usageLine(c, started)}` });
        }
        return;
      }
    } catch (e) { console.log('classify failed, falling back to draft', e.message); if (manual) return; }
  }
  if (manual && !force) return;
  const frame = await replyFrame(env, t, t.lang, H);   // 고정 인사말·맺음말이 있으면 AI 는 본문만
  const d = await ai.draft({ ticket: ticketInfo(t), messages: convo,
    rules: activeRules, categoryEn: H.categoryEnMap(), aiGuide: S.aiGuide || '', bodyOnly: !!frame });
  const lang = LANG_LABEL[lg][d.replyLang] || d.replyLang || LANG_LABEL[lg][t.lang] || t.lang || '';

  const rule = d.autoClass ? activeRules.find((r) => r.id === d.autoClass) : null;
  // 지침이 정한 태그·우선순위는 처리 방식과 상관없이 붙임
  if (rule) {
    await addLabels(env, ticketId, [autoLabel(rule.id), ...(rule.tags || [])]);
    if (rule.priority && rule.priority !== t.priority) await updateTicket(env, ticketId, 'ai', { priority: rule.priority });
  }
  const ruleLine = rule ? tr(lg, 'ai_rule_line', { name: rule.name || rule.id, mode: tr(lg, rule.action === 'send' ? 'ai_mode_send' : rule.action === 'none' ? 'ai_mode_none' : 'ai_mode_draft') }) : '';
  if (rule && rule.action === 'none') {
    await insertMessage(env, ticketId, { sender: 'ai', internal: true, kind: 'ai_memo', refId: ref,
      body: [ruleLine, d.agentNote || '', usageLine(d, started)].filter(Boolean).join('\n') });
    return;
  }
  if (!force && rule && rule.action === 'send' && AR.enabled && !d.needsHuman && d.reply && !t.incident_id) {
    const tpl = rule.useTemplate ? String(rule.templates[d.replyLang] || rule.templates[t.lang] || '').trim() : '';
    await insertMessage(env, ticketId, { sender: 'ai', refId: ref, kind: 'ai_auto',
      body: tpl ? H.fillVars(tpl, { ticket: ticketId, category: t.category, lang: d.replyLang || t.lang })
        : ((await replyFrame(env, t, d.replyLang || t.lang, H))?.wrap(d.reply) || d.reply) });   // AI 문구는 고정 인사말·맺음말로 감쌈
    await addLabels(env, ticketId, ['auto_replied']);
    await insertMessage(env, ticketId, { sender: 'ai', internal: true, kind: 'ai_memo', refId: ref,
      body: `${tr(lg, 'ai_auto_sent', { name: rule.name || d.autoClass, lang, src: tr(lg, tpl ? 'ai_src_tpl' : 'ai_src_ai') })}\n${d.agentNote || ''}\n${usageLine(d, started)}` });
    return;
  }
  const memo = [
    ruleLine,
    d.needsHuman ? `${tr(lg, 'ai_needs_human')}${d.reason ? ` : ${d.reason}` : ''}` : tr(lg, 'ai_ok'),
    d.agentNote || '',
    t.incident_id ? tr(lg, 'ai_incident', { id: t.incident_id }) : '',
    t.channel === 'anon' ? tr(lg, 'ai_anon_email') : '',
    usageLine(d, started),
  ].filter(Boolean).join('\n');
  await insertMessage(env, ticketId, { sender: 'ai', internal: true, kind: 'ai_memo', refId: ref, body: memo });
  await insertMessage(env, ticketId, { sender: 'ai', internal: true, kind: 'ai_draft', refId: ref, body: d.reply });
}

// 상담원 내부 메모의 '/ai 수정 방향' → 현재 초안을 고쳐 새 초안으로 추가
export async function aiReviseJob(env, ticketId, messageId) {
  const t = await getTicket(env, ticketId);
  if (!t) return;
  const { results: msgs } = await env.DB.prepare('SELECT * FROM messages WHERE ticket_id = ? ORDER BY id').bind(ticketId).all();
  const cmd = msgs.find((m) => m.id === messageId);
  if (!cmd || !cmd.internal || cmd.sender !== 'agent') return;
  if (msgs.some((m) => m.ref_id === messageId)) return;
  const lines = plain(cmd.body).split('\n');
  let at = -1;
  for (let i = lines.length - 1; i >= 0; i--) if (/^[ \t]*`?\/ai(?:\s|$)/i.test(lines[i])) { at = i; break; }
  if (at < 0) return;
  const instruction = [lines[at].replace(/^[ \t]*`?\/ai/i, ''), ...lines.slice(at + 1)].join('\n').replace(/`/g, '').trim().slice(0, 2000);
  if (!instruction) return;
  let current = lines.slice(0, at).join('\n').trim();
  if (!current) current = plain([...msgs].reverse().find((m) => m.kind === 'ai_draft')?.body || '');
  const S = await settingsOf(env).load();
  const lg = await L(env);
  const ai = await aiFor(env);
  const started = Date.now();
  const r = await ai.revise({ ticket: ticketInfo(t), messages: aiMessages(msgs.filter((m) => !m.internal)), draft: current, instruction, categoryEn: formHelpers(S).categoryEnMap(), bodyOnly: !!(await replyFrame(env, t, t.lang)) });
  await insertMessage(env, ticketId, { sender: 'ai', internal: true, kind: 'ai_memo', refId: messageId,
    body: [tr(lg, 'ai_revised'), `${tr(lg, 'ai_instruction')}: ${instruction.slice(0, 300)}`, r.note ? `${tr(lg, 'ai_changed')}: ${r.note}` : '', usageLine(r, started)].filter(Boolean).join('\n') });
  await insertMessage(env, ticketId, { sender: 'ai', internal: true, kind: 'ai_draft', refId: messageId, body: r.reply });
}

// FCM · APNs 직접 발송: 이 유저가 등록한 기기 토큰(최근 5개)에 보냄. 못 쓰는 토큰은 지움
const maskTok = (t) => `${String(t).slice(0, 8)}…${String(t).slice(-6)}`;
export async function sendDirect(env, { contactId, ge, I, dryRun = false, title, body, data = {} }) {
  const { results: toks } = await env.DB.prepare('SELECT * FROM push_tokens WHERE contact_id = ? ORDER BY updated_at DESC LIMIT 5').bind(contactId).all();
  const out = { devices: toks.length, sent: 0, removed: 0, failed: 0, results: [] };
  const apnsCfg = { key: env.APNS_KEY, keyId: env.APNS_KEY_ID, teamId: env.APNS_TEAM_ID, bundleId: I.apns_bundle_id, sandbox: !!I.apns_sandbox };
  for (const t of toks) {
    let r;
    try {
      if (dryRun) { console.log(`[push] DRY_RUN ${t.provider} ${maskTok(t.token)} ${JSON.stringify({ title, body, data })}`); r = { ok: true, dryRun: true }; }
      else if (t.provider === 'fcm') r = env.FCM_SERVICE_ACCOUNT ? await sendFcm(parseServiceAccount(env.FCM_SERVICE_ACCOUNT), t.token, { title, body, data, androidChannel: env.ANDROID_CHANNEL_ID || '' }) : { ok: false, error: 'fcm_not_configured' };
      else r = apnsCfg.key && apnsCfg.keyId && apnsCfg.teamId && apnsCfg.bundleId ? await sendApns(apnsCfg, t.token, { title, body, data }) : { ok: false, error: 'apns_not_configured' };
    } catch (e) { r = { ok: false, error: e.message || 'send_failed', detail: e.detail }; }
    if (r.ok) {
      out.sent++;
      if (!r.dryRun) await env.DB.prepare('UPDATE push_tokens SET last_sent_at = unixepoch(), fail_count = 0 WHERE id = ?').bind(t.id).run();
    } else if (r.invalid || (r.suspect && t.fail_count + 1 >= 5)) {
      out.removed++;
      await env.DB.prepare('DELETE FROM push_tokens WHERE id = ?').bind(t.id).run();
    } else {
      out.failed++;
      if (r.suspect) await env.DB.prepare('UPDATE push_tokens SET fail_count = fail_count + 1 WHERE id = ?').bind(t.id).run();
    }
    out.results.push({ provider: t.provider, platform: t.platform, token: maskTok(t.token), ok: !!r.ok, removed: !r.ok && (r.invalid || (r.suspect && t.fail_count + 1 >= 5)), error: r.error || '', detail: r.detail || '' });
  }
  return out;
}

// 답장 알림 (FCM·APNs 직접 · 웹훅 · CleverTap). 게임 서버별(LIVE·QA) 설정을 따름. 비로그인 문의 제외
export async function pushJob(env, messageId) {
  const m = await env.DB.prepare('SELECT m.*, t.usn, t.lang, t.category, t.game_env, t.channel, t.contact_id FROM messages m JOIN tickets t ON t.id = m.ticket_id WHERE m.id = ?').bind(messageId).first();
  if (!m || m.internal || !['agent', 'ai'].includes(m.sender)) return;
  const S = await settingsOf(env).load();
  const P = S.push;
  if (!P.enabled) return;
  const done = await env.DB.prepare("SELECT 1 FROM ticket_events WHERE ticket_id = ? AND action = 'push' AND after_val = ?").bind(m.ticket_id, String(messageId)).first();
  if (done) return;
  const usn = cleanUid(m.usn);
  const ge = m.game_env === 'dev' ? 'dev' : 'live';
  const I = (await getIntegration(env))[ge];   // 티켓이 들어온 앱(LIVE·QA)의 알림 설정
  if (I.push_provider === 'off') return;
  if (!usn && I.push_provider !== 'direct') return;   // 익명 유저는 기기 토큰(FCM·APNs 직접)으로만 알림
  const allow = new Set(String(I.push_allow_usns || '').split(',').map((s) => s.trim()).filter(Boolean));
  if (allow.size && !allow.has(usn)) return;
  if (m.channel === 'anon') return;   // 이메일 문의
  const isOutbound = m.kind === 'outbound';   // 먼저 보낸 메시지 자체 (그 뒤 대화 답장은 일반 답장)
  const eventMode = I.push_provider === 'clevertap' && I.push_mode !== 'direct';
  if (!eventMode && !isOutbound) {
    const prev = await env.DB.prepare(
      "SELECT created_at FROM messages WHERE ticket_id = ? AND internal = 0 AND sender IN ('agent','ai') AND id < ? ORDER BY id DESC LIMIT 1",
    ).bind(m.ticket_id, messageId).first();
    if (prev && m.created_at - prev.created_at < Number(env.PUSH_THROTTLE_SEC || 60)) return; // 연속 답장은 한 번만 알림
  }
  const lang = TEMPLATE_LANGS.includes(m.lang) ? m.lang : 'en';
  const T = isOutbound && P.outboundTexts ? P.outboundTexts : P.texts;
  const tx = T[lang] || T.en;
  if (I.push_provider === 'direct') {
    if (!m.contact_id) return;
    const r = await sendDirect(env, { contactId: m.contact_id, ge, I, dryRun: I.push_dry_run, title: tx.title, body: tx.body,
      data: { origin: 'kdesk', kdesk: isOutbound ? 'outbound' : 'reply', ticket_id: Number(m.ticket_id), deep_link: P.deepLink || '' } });
    if (!r.sent && r.failed) {   // 보낼 기기는 있는데 모두 실패 → 큐가 다시 시도, 개발 탭 실패 로그에 남음
      const f = r.results.find((x) => !x.ok && !x.removed);
      throw Object.assign(new Error(`push_${f?.error || 'failed'}`), { detail: f?.detail || '' });
    }
    if (!r.sent) return;   // 등록된 기기가 없음 (앱에서 알림 권한을 안 줬거나 SDK 가 토큰을 등록하지 않음)
  } else if (I.push_provider === 'webhook') {
    await sendWebhook({ url: I.push_webhook_url, secret: env.PUSH_WEBHOOK_SECRET, dryRun: I.push_dry_run, payload: {
      event: isOutbound ? 'outbound' : 'reply', user_id: usn, game_env: ge, ticket_id: Number(m.ticket_id), lang, category: m.category || '',
      title: tx.title, body: tx.body, deep_link: P.deepLink || '', has_button: isOutbound && /\n\[\[button:/.test(m.body), sent_at: now() } });
  } else {
    const ct = createCleverTap({ accountId: secretFor(env, 'CLEVERTAP_ACCOUNT_ID', ge), passcode: secretFor(env, 'CLEVERTAP_PASSCODE', ge), region: I.clevertap_region,
      dryRun: I.push_dry_run, androidChannel: env.CLEVERTAP_ANDROID_CHANNEL });
    if (eventMode) {
      await ct.sendEvent({ identity: usn, name: isOutbound ? I.push_outbound_event_name : I.push_event_name,
        data: { origin: 'kdesk', ticket_id: Number(m.ticket_id), lang, category: m.category || '', kdesk: isOutbound ? 'outbound' : 'reply', has_button: isOutbound && /\n\[\[button:/.test(m.body) } });   // 캠페인 푸시에 키 kdesk=reply 를 넣어야 SDK 가 배지를 갱신
    } else {
      await ct.sendPush({ identity: usn, title: tx.title, body: tx.body, deepLink: P.deepLink, extras: { origin: 'kdesk', kdesk: isOutbound ? 'outbound' : 'reply', ticket_id: String(m.ticket_id) } });
    }
  }
  await logEvent(env, m.ticket_id, 'system', 'push', null, String(messageId));
}

/* ───────── 인게임 문의 API ───────── */

// 같은 유저 ID 라도 LIVE·QA 앱은 다른 유저. QA 는 identifier 앞에 qa_
const contactKey = (usn, ge) => (ge === 'dev' ? `qa_usn_${usn}` : `usn_${usn}`);
const SESSION_SEC = 24 * 3600;

/** 앱 (SDK Install 에 넣는 App ID) */
export async function getApp(env, id) {
  if (!/^app_[a-z0-9]{8,40}$/.test(String(id || ''))) return null;
  return env.DB.prepare('SELECT * FROM apps WHERE id = ?').bind(id).first();
}
/** 신원 확인 값: HMAC-SHA256(user_id, 앱의 신원 확인 키) 를 hex 로 (헬프쉬프트 user authentication token 과 같은 방식) */
export function userAuthToken(secret, userId) {
  return crypto.createHmac('sha256', String(secret)).update(String(userId)).digest('hex');
}
const sameHex = (a, b) => { const x = Buffer.from(String(a || '').toLowerCase()), y = Buffer.from(String(b || '').toLowerCase()); return x.length === y.length && crypto.timingSafeEqual(x, y); };

/** 문의 세션 토큰 (K Desk 가 직접 발급, 24시간). 게임 서버는 관여하지 않음 */
async function ensureSessionSecret(env) {
  if (!env.JWT_SECRET) { env.JWT_SECRET = randomSecret(32); await setSecret(env, 'JWT_SECRET', env.JWT_SECRET); }
  return env.JWT_SECRET;
}
async function issueSession(env, { contact, usn, ge, appId }) {
  const now = Math.floor(Date.now() / 1000);
  const token = signJwt({ typ: 'kdesk_session', cid: contact.id, external_id: usn || '', ge, app: appId || '', iat: now, exp: now + SESSION_SEC }, await ensureSessionSecret(env));
  return { token, expires_at: now + SESSION_SEC, user_id: usn || null, anonymous: !usn };
}

/** POST /cs/session — SDK 가 앱 ID + 유저 정보로 문의 세션을 받음
 *  body: { app_id, user_id?, user_name?, user_email?, user_auth_token?, device_id }  (user_id 가 없으면 기기 기준 익명 유저) */
async function createSession(env, b) {
  const app = await getApp(env, b.app_id);
  if (!app) throw new HttpError(404, 'unknown_app');
  const ge = app.game_env === 'dev' ? 'dev' : 'live';
  const usn = cleanUid(b.user_id);
  const name = String(b.user_name || '').trim().slice(0, 80) || null;
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(b.user_email || '').trim()) ? String(b.user_email).trim().slice(0, 200) : null;
  let contact;
  if (usn) {
    if (app.verify) {
      if (!b.user_auth_token) throw Object.assign(new HttpError(401, 'auth_failed'), { reason: 'auth_token_not_provided' });
      if (!sameHex(b.user_auth_token, userAuthToken(app.secret, usn))) throw Object.assign(new HttpError(401, 'auth_failed'), { reason: 'invalid_auth_token' });
    }
    contact = await findOrCreateContact(env, { identifier: contactKey(usn, ge), usn, name, email, gameEnv: ge });
    if (name && contact.name !== name) await env.DB.prepare('UPDATE contacts SET name = ? WHERE id = ?').bind(name, contact.id).run();
  } else {
    const device = String(b.device_id || '').trim().slice(0, 100);
    if (device.length < 8) throw new HttpError(400, 'device_id_required');
    const identifier = `anon_${ge}_${crypto.createHash('sha256').update(`${app.id}:${device}`).digest('hex').slice(0, 24)}`;
    contact = await findOrCreateContact(env, { identifier, name: 'Guest', gameEnv: ge });
  }
  return issueSession(env, { contact, usn, ge, appId: app.id });
}

async function authUser(env, req) {
  const raw = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!raw || !env.JWT_SECRET) throw new HttpError(401, 'invalid_token');
  const claims = verifyJwt(raw, env.JWT_SECRET, { requireExp: true });
  if (claims.typ !== 'kdesk_session' || !claims.cid) throw new HttpError(401, 'invalid_token');
  const c = await env.DB.prepare('SELECT id, email FROM contacts WHERE id = ?').bind(claims.cid).first();
  if (!c) throw new HttpError(401, 'invalid_token');
  return { usn: claims.external_id || '', contactId: c.id, email: c.email || '', claims, gameEnv: claims.ge === 'dev' ? 'dev' : 'live' };
}

const json = (status, obj, extra = {}) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', ...extra },
});

/** /cs/*, /dev/*, /avatars/* 처리. 해당 없으면 null */
export async function handleCs(req, env) {
  const url = new URL(req.url);
  const p = url.pathname, method = req.method;
  const query = Object.fromEntries(url.searchParams);
  try {
    if (method === 'OPTIONS' && p.startsWith('/cs/')) {
      return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, DELETE' } });
    }
    // SDK 시작 설정 (공개): 문의 화면 주소 · 사용 여부 · 안 읽은 답장 확인 간격
    if (method === 'GET' && p === '/cs/config') {
      if (query.app_id && !(await getApp(env, query.app_id))) throw new HttpError(404, 'unknown_app');
      const I = await getIntegration(env);
      const base = (env.APP_URL || url.origin).replace(/\/+$/, '');
      return json(200, { enabled: I.sdk_enabled, chat_url: I.webview_url || `${base}/chat`, api_base: url.origin, unread_poll_sec: I.sdk_unread_poll_sec, config_ttl_sec: Number(env.SDK_CONFIG_TTL_SEC || 21600), bridge_version: 2, server_version: env.KDESK_VERSION || null },
        { 'Cache-Control': 'public, max-age=60' });
    }
    // 문의 화면 문구 + 문의 유형/질문 구성 (공개)
    if (method === 'GET' && p === '/cs/ui') {
      const S = await settingsOf(env).load();
      const B = await brandOf(env);
      return json(200, { ...mergeUi(I18N_DEFAULTS, S.ui.texts), form: S.form, aliases: S.categoryAliases || {}, brand: { name: B.name, bot_name: B.bot_name } });
    }
    // 프로필 아이콘: R2(설정 페이지에서 올린 것) → 없으면 기본 정적 파일
    const avm = method === 'GET' && p.match(/^\/avatars\/([a-z0-9_-]{1,40})\.(png|jpg|webp)$/);
    if (avm) {
      const obj = await env.FILES.get(`avatars/${avm[1]}.${avm[2]}`);
      if (obj) return new Response(obj.body, { headers: { 'Content-Type': obj.httpMetadata?.contentType || 'image/png', 'Cache-Control': 'public, max-age=60' } });
      return env.ASSETS.fetch(req);
    }
    // 문의 세션 (SDK Install(appId) + Login(userId…) 뒤 첫 요청)
    if (method === 'POST' && p === '/cs/session') {
      try { return json(200, await createSession(env, await req.json().catch(() => ({})))); }
      catch (e) { if (e.code === 'auth_failed') return json(401, { error: 'auth_failed', reason: e.reason }); throw e; }
    }
    // 테스트 전용: 관리자가 아무 유저로 문의 세션 받기 (채팅 화면 미리보기 · 테스트 문의)
    if (method === 'GET' && p === '/dev/token') {
      if (!devAllowed(env)) throw new HttpError(404, 'not_found');
      const usn = cleanUid(query.usn) || '1000123';
      const t = now();
      const email = 'email' in query ? String(query.email).trim() : (env.DEV_TOKEN_EMAIL || '');
      const token = await devToken(env, usn, query.game_env === 'dev' ? 'dev' : 'live', { name: query.name, email });
      return json(200, { token, usn });
    }
    if (method === 'POST' && p === '/dev/close-latest') {
      if (!devAllowed(env)) throw new HttpError(404, 'not_found');
      const body = await req.json().catch(() => ({}));
      const usn = cleanUid(query.usn || body.usn);
      if (!usn) throw new HttpError(400, 'usn_required');
      const ge = (query.game_env || body.game_env) === 'dev' ? 'dev' : 'live';
      const c = await findOrCreateContact(env, { identifier: contactKey(usn, ge), usn, gameEnv: ge });
      const t = await latestTicket(env, c.id);
      if (!t || t.status === 'closed') return json(200, { closed: null });
      await updateTicket(env, t.id, 'system', { status: 'closed' });   // 테스트용 강제 종료
      return json(200, { closed: t.id });
    }
    // 비로그인(익명) 문의: 접수만 가능, 답변은 이메일
    if (method === 'POST' && p === '/cs/anon/tickets') {
      const b = await req.json().catch(() => ({}));
      const deviceId = String(b.device_id || '').trim().slice(0, 100);
      const email = String(b.email || '').trim().slice(0, 200);
      if (!deviceId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'device_id_and_email_required');
      const identifier = `dev_${crypto.createHash('sha256').update(deviceId).digest('hex').slice(0, 24)}`;
      const c = await findOrCreateContact(env, { identifier, email, name: 'Guest', note: `익명 문의 device_id=${deviceId}` });
      const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM tickets WHERE contact_id = ? AND created_at > ?').bind(c.id, now() - 600).first();
      if ((recent?.n || 0) >= 5) throw new HttpError(429, 'too_many_requests');
      return json(201, await createTicket(env, { anonymous: true, contactId: c.id, deviceId, email, usn: '' }, b));
    }
    if (p.startsWith('/cs/')) {
      const user = await authUser(env, req);
      if (method === 'GET' && p === '/cs/unread') {
        const lastSeen = Number(query.last_seen || 0);
        const th = await thread(env, user.contactId);
        const agentMsgs = th.messages.filter((m) => m.from === 'agent');
        return json(200, { unread: agentMsgs.filter((m) => m.id > lastSeen).length, latest_agent_message_id: agentMsgs.length ? agentMsgs[agentMsgs.length - 1].id : 0 });
      }
      // 기기 푸시 토큰 등록·삭제 (FCM·APNs 직접 발송용). 같은 토큰은 하나만, 유저당 최근 10개까지
      if (p === '/cs/push-token' && (method === 'POST' || method === 'DELETE')) {
        const b = await req.json().catch(() => ({}));
        const token = String(b.token || '').trim();
        if (!/^[\w:.\-]{20,4096}$/.test(token)) throw new HttpError(400, 'invalid_push_token');
        if (method === 'DELETE') {
          await env.DB.prepare('DELETE FROM push_tokens WHERE token = ? AND contact_id = ?').bind(token, user.contactId).run();
          return json(200, { ok: true });
        }
        const provider = ['fcm', 'apns'].includes(b.provider) ? b.provider : (/^[0-9a-f]{64,200}$/i.test(token) ? 'apns' : 'fcm');
        if (provider === 'apns' && !/^[0-9a-f]{64,200}$/i.test(token)) throw new HttpError(400, 'invalid_apns_token');
        const platform = ['android', 'ios'].includes(b.platform) ? b.platform : (provider === 'apns' ? 'ios' : '');
        await env.DB.batch([
          env.DB.prepare(`INSERT INTO push_tokens (contact_id, usn, game_env, provider, platform, token, app_version) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(token) DO UPDATE SET contact_id = excluded.contact_id, usn = excluded.usn, game_env = excluded.game_env, provider = excluded.provider,
              platform = excluded.platform, app_version = excluded.app_version, fail_count = 0, updated_at = unixepoch()`)
            .bind(user.contactId, user.usn, user.gameEnv, provider, platform, token, String(b.app_version || '').slice(0, 40) || null),
          env.DB.prepare('DELETE FROM push_tokens WHERE contact_id = ? AND id NOT IN (SELECT id FROM push_tokens WHERE contact_id = ? ORDER BY updated_at DESC LIMIT 10)').bind(user.contactId, user.contactId),
        ]);
        return json(200, { ok: true, provider });
      }
      if (method === 'GET' && p === '/cs/thread') return json(200, { ...(await thread(env, user.contactId)), user: { has_email: !!(user.email || user.claims?.email) } });
      if (method === 'POST' && p === '/cs/tickets') return json(201, await createTicket(env, user, await req.json().catch(() => ({}))));
      if (method === 'POST' && p === '/cs/messages') return json(201, await addUserMessage(env, user, await req.json().catch(() => ({}))));
      // 만족도 (1~5)
      if (method === 'POST' && p === '/cs/csat') {
        const b = await req.json().catch(() => ({}));
        const t = await getTicket(env, Number(b.ticket_id));
        if (!t || Number(t.contact_id) !== Number(user.contactId)) throw new HttpError(404, 'ticket_not_found');
        const s = Math.max(1, Math.min(5, Number(b.score) || 0));
        await env.DB.prepare('UPDATE tickets SET csat = ? WHERE id = ?').bind(s, t.id).run();
        await logEvent(env, t.id, 'user', 'csat', null, s);
        return json(200, { ok: true });
      }
    }
    return null;
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status >= 500) console.error('[cs]', e.code || e.message, e.detail || '', e.stack || '');
    return json(status, { error: e.code || 'internal_error' });
  }
}

/* ───────── CS 설정 페이지 API (상담사 앱 관리자 전용, index.ts 에서 권한 확인 후 호출) ───────── */
export async function adminSettingsGet(env) {
  return { settings: await settingsOf(env).load(), langs: TEMPLATE_LANGS, uiDefaults: I18N_DEFAULTS };
}
export async function adminSettingsPut(env, body) {
  const settings = await settingsOf(env).save(body);
  const lg = await L(env);
  // 문의 유형 순서·새 유형·한국어 이름을 상담사 앱 목록에도 반영 (문의 유형은 채팅 SDK 한 곳에서 관리)
  const cats = settings.form?.categories || [];
  if (cats.length) await env.DB.batch(cats.map((c, i) => env.DB.prepare(
    'INSERT INTO categories (code, name_ko, sort) VALUES (?, ?, ?) ON CONFLICT(code) DO UPDATE SET name_ko = excluded.name_ko, sort = excluded.sort',
  ).bind(c.id, c.name?.[lg] || c.name?.en || c.name?.ko || c.id, i + 1)));
  return { settings };
}
export async function avatarsList(env) {
  const r = await env.FILES.list({ prefix: 'avatars/' });
  return { avatars: r.objects.map((o) => { const f = o.key.slice(8); return { name: f.replace(/\.\w+$/, ''), file: f, size: o.size, mtime: o.uploaded.getTime() }; }) };
}
export async function avatarPut(env, name, body) {
  const m = String(body?.data || '').match(/^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new HttpError(400, 'bad_image');
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length < 100 || buf.length > 1024 * 1024) throw new HttpError(413, 'image_size');
  const ext = buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? 'png'
    : (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) ? 'jpg'
    : (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') ? 'webp' : null;
  if (!ext) throw new HttpError(400, 'bad_image');
  for (const e of ['png', 'jpg', 'webp']) if (e !== ext) await env.FILES.delete(`avatars/${name}.${e}`);
  await env.FILES.put(`avatars/${name}.${ext}`, buf, { httpMetadata: { contentType: { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[ext] } });
  return { ok: true, name, file: `${name}.${ext}` };
}
export async function avatarDelete(env, name) {
  for (const e of ['png', 'jpg', 'webp']) await env.FILES.delete(`avatars/${name}.${e}`);
  return { ok: true };
}

/** 개발 탭 테스트 도구용 문의 세션 (관리자만, devAllowed 일 때) */
export async function devToken(env, usn, ge = 'live', { name, email } = {}) {
  const contact = await findOrCreateContact(env, { identifier: contactKey(usn, ge), usn, name: name || `Player${usn}`, email: email || null, gameEnv: ge });
  return (await issueSession(env, { contact, usn, ge, appId: '' })).token;
}

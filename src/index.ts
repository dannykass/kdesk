// K Desk index v3 (v3: 앱 관리(App ID·신원 확인 키) — 헬프쉬프트식 연동, 설치 언어(영어 기본·한국어) / v2: FCM·APNs 직접 알림) - 라우팅 (설치·로그인 · 인게임 문의 API · 상담사 API · 문의 화면 설정 API · 큐 · Cron)
import { Hono } from "hono";
import { csrf } from "hono/csrf";
import type { Env, Vars, JobMsg, Ticket } from "./types";
import { VERSION } from "./types";
import { sessionAuth, requireRole, invalidateAgents, startSession, endSession, endAllSessions, hashPassword, verifyPassword, checkLogin,
  issueLink, agentByLink, passwordProblem, sha256hex, randomToken } from "./auth";
import { getTicket, getSettings, invalidateSettings, getCategories, updateTicket, logEvent, now } from "./db";
import { runCron, autoAssign } from "./rules";
import { conditionsSql, parseConditions, listViews, findView, invalidateViews } from "./views";
import { inviteText, isEmail } from "./team";
import { uiLangOf, localizeSeeds, tr } from "./i18n";
import { withRuntime, setSecret, storedSecrets, secretSources, randomSecret, EDITABLE_SECRETS, REVEALABLE, LONG_SECRETS } from "./secrets";
// @ts-ignore - JS 모듈
import { parseServiceAccount, pemToDer } from "./cs/pushdirect.mjs";
import { getIntegration, saveIntegration, secretStatus } from "./integration";
import { devAllowed, canAutoLogin } from "./envguard";
import { dbSession } from "./replica";
import { exportConfig, importConfig, SECTIONS, SECTION_LABEL } from "./configio";
// @ts-ignore - JS 모듈
import * as cs from "./cs/desk.mjs";

const app = new Hono<{ Bindings: Env; Variables: Vars }>();
app.get("/api/health", (c) => c.json({ ok: true, app: "K Desk", version: VERSION, environment: c.env.ENVIRONMENT || "local" }));
// 다른 사이트에서 상담사 쿠키로 요청을 보내지 못하게 (상담사·설치·설정 API)
app.use("/api/*", csrf());
app.use("/auth/*", csrf());
app.use("/admin/api/*", csrf());
app.use("/dev/*", csrf());

// 인게임 문의 화면 API (JWT) · 프로필 아이콘 · 테스트 엔드포인트
app.all("/cs/*", async (c) => (await cs.handleCs(c.req.raw, { ...c.env, KDESK_VERSION: VERSION })) ?? c.json({ error: "not_found" }, 404));   // 버전: /cs/config 로 배포 확인
// 로컬 개발 전용: Cron 즉시 실행 (tools/e2e.mjs 가 씀)
app.post("/dev/cron", async (c) => (canAutoLogin(c.env) ? c.json(await runCron(c.env)) : c.notFound()));
// 테스트 토큰 등 /dev/* 는 관리자만 (개발 탭과 같은 권한)
app.use("/dev/*", sessionAuth, async (c, next) => (c.get("agent").role === "admin" ? next() : c.json({ error: "forbidden" }, 403)));
app.all("/dev/*", async (c) => (await cs.handleCs(c.req.raw, c.env)) ?? c.json({ error: "not_found" }, 404));
app.get("/avatars/*", async (c) => (await cs.handleCs(c.req.raw, c.env)) ?? c.notFound());

/* ───────── 설치 · 로그인 (공개) ───────── */
const ALL_LANGS = "ko,en,ja,zh-hant,zh-hans";
const newAppId = () => "app_" + randomToken(12).toLowerCase().replace(/[^a-z0-9]/g, "").padEnd(12, "0").slice(0, 16);
const parseJ = (s: string | undefined) => { try { return JSON.parse(s || "{}") || {}; } catch { return {}; } };
const hasAdmin = async (env: Env) => !!(await env.DB.prepare("SELECT 1 FROM agents WHERE role = 'admin' AND active = 1 AND password_hash IS NOT NULL LIMIT 1").first());
const authApi = new Hono<{ Bindings: Env; Variables: Vars }>();
authApi.get("/state", async (c) => {
  let ready = true;
  try { await c.env.DB.prepare("SELECT 1 FROM agents LIMIT 1").first(); } catch { ready = false; }   // DB 표가 아직 없음 (배포 중)
  const s = ready ? await getSettings(c.env) : {};
  return c.json({ db_ready: ready, setup_needed: ready ? !(await hasAdmin(c.env)) : true, setup_code_required: !!c.env.SETUP_CODE,
    service: parseJ((s as any).brand).name || "", ui_lang: uiLangOf(s as any), version: VERSION });
});
// 설치 마법사: 첫 관리자 만들기 + 서비스 이름 + 게임 연동 키 자동 생성 + 복구 코드 발급
authApi.post("/setup", async (c) => {
  const env = c.env;
  if (await hasAdmin(env)) return c.json({ error: "already_setup" }, 409);
  const b = await c.req.json().catch(() => ({}));
  if (env.SETUP_CODE && String(b.setup_code || "").trim() !== String(env.SETUP_CODE).trim()) return c.json({ error: "bad_setup_code" }, 403);
  const email = String(b.email || "").trim().toLowerCase();
  const name = String(b.name || "").trim().slice(0, 40) || email.split("@")[0];
  const service = String(b.service || "").trim().slice(0, 60);
  if (!isEmail(email)) return c.json({ error: "bad_email" }, 400);
  if (!service) return c.json({ error: "service_required" }, 400);
  const pwErr = passwordProblem(b.password);
  if (pwErr) return c.json({ error: pwErr }, 400);
  const recovery = randomToken(18);
  const origin = new URL(c.req.url).origin;
  const lang = b.lang === "ko" ? "ko" : "en";
  const sec = await storedSecrets(env);
  if (!env.JWT_SECRET && !sec.JWT_SECRET) await setSecret(env, "JWT_SECRET", randomSecret(32));   // 문의 세션 토큰 서명 키 (내부용)
  await localizeSeeds(env, lang);
  const brand = { name: service, about: String(b.about || "").trim().slice(0, 500), bot_name: "" };
  const put = (k: string, v: string) => env.DB.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(k, v);
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO agents (email, name, role, langs, status, joined_at, password_hash) VALUES (?, ?, 'admin', ?, 'active', unixepoch(), ?)
      ON CONFLICT(email) DO UPDATE SET name = excluded.name, role = 'admin', active = 1, status = 'active', password_hash = excluded.password_hash`)
      .bind(email, name, ALL_LANGS, await hashPassword(String(b.password))),
    env.DB.prepare("UPDATE agents SET prefs = json_set(prefs, '$.ui_lang', ?) WHERE email = ?").bind(lang, email),
    put("brand", JSON.stringify(brand)),
    put("app_url", origin),
    put("ui_lang", lang),
    env.DB.prepare("INSERT INTO apps (id, name, game_env, secret) SELECT ?, ?, 'live', ? WHERE NOT EXISTS (SELECT 1 FROM apps)").bind(newAppId(), service, randomSecret(32)),
    put("setup", JSON.stringify({ at: Math.floor(Date.now() / 1000), by: email, recovery_hash: await sha256hex(recovery) })),
  ]);
  invalidateSettings();
  const a = await env.DB.prepare("SELECT id FROM agents WHERE email = ?").bind(email).first<{ id: number }>();
  await startSession(c, a!.id);
  return c.json({ ok: true, recovery_code: recovery });
});
authApi.post("/login", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const r = await checkLogin(c.env, String(b.email || "").trim().toLowerCase(), String(b.password || ""));
  if (!r.agent) return c.json({ error: r.error }, r.error === "locked" ? 429 : 401);
  await startSession(c, r.agent.id);
  return c.json({ ok: true });
});
authApi.post("/logout", async (c) => { await endSession(c); return c.json({ ok: true }); });
// 초대·재설정 링크 확인 / 비밀번호 정하기
authApi.get("/invite", async (c) => {
  const a = await agentByLink(c.env, String(c.req.query("token") || ""));
  if (!a) return c.json({ error: "invalid_link" }, 404);
  return c.json({ email: a.email, name: a.name, reset: !!a.password_hash });
});
authApi.post("/invite", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const a = await agentByLink(c.env, String(b.token || ""));
  if (!a) return c.json({ error: "invalid_link" }, 404);
  const pwErr = passwordProblem(b.password);
  if (pwErr) return c.json({ error: pwErr }, 400);
  const name = String(b.name || "").trim().slice(0, 40) || a.name;
  await c.env.DB.prepare(`UPDATE agents SET password_hash = ?, name = ?, invite_hash = NULL, invite_expires = NULL, failed_logins = 0, locked_until = NULL,
      status = 'active', joined_at = COALESCE(joined_at, unixepoch()) WHERE id = ?`).bind(await hashPassword(String(b.password)), name, a.id).run();
  await endAllSessions(c.env, a.id);
  await startSession(c, a.id);
  return c.json({ ok: true });
});
// 관리자 비밀번호 분실: 설치 때 받은 복구 코드로 재설정 (복구 코드는 새로 발급)
authApi.post("/recover", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const setup = parseJ((await getSettings(c.env)).setup);
  const ok = setup.recovery_hash && (await sha256hex(String(b.recovery_code || "").trim())) === setup.recovery_hash;
  const a = ok ? await c.env.DB.prepare("SELECT * FROM agents WHERE email = ? AND role = 'admin'").bind(String(b.email || "").trim().toLowerCase()).first<any>() : null;
  if (!a) { await new Promise((r) => setTimeout(r, 800)); return c.json({ error: "bad_recovery" }, 403); }
  const pwErr = passwordProblem(b.password);
  if (pwErr) return c.json({ error: pwErr }, 400);
  const recovery = randomToken(18);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE agents SET password_hash = ?, active = 1, failed_logins = 0, locked_until = NULL WHERE id = ?").bind(await hashPassword(String(b.password)), a.id),
    c.env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'setup'").bind(JSON.stringify({ ...setup, recovery_hash: await sha256hex(recovery) })),
  ]);
  invalidateSettings();
  await endAllSessions(c.env, a.id);
  await startSession(c, a.id);
  return c.json({ ok: true, recovery_code: recovery });
});
app.route("/auth", authApi);

/* ───────── 상담사 API (로그인 세션) ───────── */
const api = new Hono<{ Bindings: Env; Variables: Vars }>();
// 처리 시간을 응답 헤더로 (브라우저 개발자 도구·개발 환경 속도 점검에서 봄) + 바꾸는 요청 뒤 캐시 비움
api.use("*", async (c, next) => {
  const t0 = Date.now();
  await next();
  c.header("Server-Timing", `app;dur=${Date.now() - t0}`);
  if (c.req.method !== "GET") {
    const p = c.req.path.replace(/^\/api/, "");
    if (p.startsWith("/agents") || p.startsWith("/me")) invalidateAgents();
    if (p.startsWith("/views")) invalidateViews();
    if (p.startsWith("/fields")) cs.invalidateSysFields();
  }
});
api.use("*", dbSession);   // 읽기 복제본 세션 (로그인 확인 전에 걸어서 상담사 조회도 복제본 사용)
api.use("*", sessionAuth);
// 속도 점검: DB 한 번 왕복 시간 · 처리한 Cloudflare 데이터센터 · DB 위치
api.get("/ping", async (c) => {
  const t = Date.now();
  const r = await c.env.DB.prepare("SELECT 1 AS ok").run();
  const meta: any = r.meta || {};
  return c.json({ db_ms: Date.now() - t, colo: (c.req.raw as any).cf?.colo || "local", db_region: meta.served_by_region || "", db_primary: meta.served_by_primary ?? null });
});
const canWrite = requireRole("admin", "agent");
const adminOnly = requireRole("admin");

const publicAgent = (a: any) => { const { password_hash, invite_hash, invite_expires, failed_logins, locked_until, ...rest } = a || {}; return rest; };
api.get("/me", async (c) => c.json({ agent: publicAgent(c.get("agent")), version: VERSION, environment: c.env.ENVIRONMENT || "local", brand: parseJ((await getSettings(c.env)).brand), ui_lang: uiLangOf(await getSettings(c.env)) }));
// 내 비밀번호 바꾸기 (다른 기기의 로그인은 끊김)
api.post("/me/password", async (c) => {
  const b = await c.req.json();
  const me = c.get("agent") as any;
  if (me.password_hash && !(await verifyPassword(String(b.current || ""), me.password_hash))) return c.json({ error: "bad_current" }, 403);
  const pwErr = passwordProblem(b.password);
  if (pwErr) return c.json({ error: pwErr }, 400);
  await c.env.DB.prepare("UPDATE agents SET password_hash = ? WHERE id = ?").bind(await hashPassword(String(b.password)), me.id).run();
  await endAllSessions(c.env, me.id);
  await startSession(c, me.id);
  return c.json({ ok: true });
});
// 서비스 정보 (이름 · AI 에게 알려 줄 소개 · 채팅 화면 봇 이름) — 관리자
api.put("/brand", requireRole("admin"), async (c) => {
  const b = await c.req.json();
  const cur = parseJ((await getSettings(c.env)).brand);
  const next = {
    name: String(b.name ?? cur.name ?? "").trim().slice(0, 60) || cur.name || "K Desk",
    about: String(b.about ?? cur.about ?? "").trim().slice(0, 500),
    bot_name: String(b.bot_name ?? cur.bot_name ?? "").trim().slice(0, 30),
  };
  await c.env.DB.prepare("INSERT INTO settings (key, value) VALUES ('brand', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(next)).run();
  invalidateSettings();
  return c.json(next);
});


// 내 프로필: 사내 이름 · 앱 표시 이름(유저 말풍선) — 누구나 자기 것만
api.patch("/me", async (c) => {
  const b = await c.req.json();
  const me = c.get("agent");
  const name = String(b.name ?? me.name).trim().slice(0, 40) || me.name;
  const pub = b.public_name === undefined ? me.public_name : (String(b.public_name || "").trim().slice(0, 30) || null);
  // 화면 설정(목록 열 순서 등): 기존 값에 덮어씀
  let prefs = me.prefs || "{}";
  if (b.prefs && typeof b.prefs === "object") {
    const merged = { ...JSON.parse(prefs || "{}"), ...b.prefs };
    const txt = JSON.stringify(merged);
    if (txt.length > 4000) return c.json({ error: "prefs_too_large" }, 400);
    prefs = txt;
  }
  await c.env.DB.prepare("UPDATE agents SET name = ?, public_name = ?, prefs = ? WHERE id = ?").bind(name, pub, prefs, me.id).run();
  return c.json({ ok: true, name, public_name: pub, prefs: JSON.parse(prefs) });
});

/* ───────── 앱 (SDK 를 붙이는 게임 · 헬프쉬프트의 Platform ID 와 같음) ───────── */
const appOut = (a: any) => ({ id: a.id, name: a.name, game_env: a.game_env, verify: !!a.verify, secret: a.secret, created_at: a.created_at });
api.get("/apps", requireRole("admin"), async (c) => c.json((await c.env.DB.prepare("SELECT * FROM apps ORDER BY created_at").all()).results.map(appOut)));
api.post("/apps", requireRole("admin"), async (c) => {
  const b = await c.req.json();
  const name = String(b.name || "").trim().slice(0, 60);
  if (!name) return c.json({ error: "name_required" }, 400);
  const id = newAppId();
  await c.env.DB.prepare("INSERT INTO apps (id, name, game_env, secret) VALUES (?, ?, ?, ?)").bind(id, name, b.game_env === "dev" ? "dev" : "live", randomSecret(32)).run();
  return c.json(appOut(await c.env.DB.prepare("SELECT * FROM apps WHERE id = ?").bind(id).first()));
});
api.put("/apps/:id", requireRole("admin"), async (c) => {
  const b = await c.req.json();
  const a = await c.env.DB.prepare("SELECT * FROM apps WHERE id = ?").bind(c.req.param("id")).first<any>();
  if (!a) return c.json({ error: "not_found" }, 404);
  await c.env.DB.prepare("UPDATE apps SET name = ?, game_env = ?, verify = ? WHERE id = ?")
    .bind(String(b.name ?? a.name).trim().slice(0, 60) || a.name, (b.game_env ?? a.game_env) === "dev" ? "dev" : "live", (b.verify ?? !!a.verify) ? 1 : 0, a.id).run();
  return c.json(appOut(await c.env.DB.prepare("SELECT * FROM apps WHERE id = ?").bind(a.id).first()));
});
// 신원 확인 키 새로 만들기 (유출됐을 때). 게임 서버의 키도 같이 바꿔야 함
api.post("/apps/:id/secret", requireRole("admin"), async (c) => {
  const r = await c.env.DB.prepare("UPDATE apps SET secret = ? WHERE id = ? RETURNING *").bind(randomSecret(32), c.req.param("id")).first();
  return r ? c.json(appOut(r)) : c.json({ error: "not_found" }, 404);
});
api.delete("/apps/:id", requireRole("admin"), async (c) => {
  const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM apps").first<{ n: number }>();
  if ((n?.n ?? 0) <= 1) return c.json({ error: "last_app" }, 400);
  await c.env.DB.prepare("DELETE FROM apps WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

// 왼쪽 뷰 목록 + 건수 (한 쿼리). ?game_env=live|dev 면 그 게임 서버 문의만 셈
api.get("/views", async (c) => {
  const s = await getSettings(c.env);
  const me = c.get("agent").email;
  const views = await listViews(c.env);
  const ge = c.req.query("game_env");
  const cols: string[] = [];
  const args: unknown[] = [];
  views.forEach((v, i) => { const [w, a] = conditionsSql(parseConditions(v.conditions), me, s); cols.push(`SUM(CASE WHEN ${w} THEN 1 ELSE 0 END) AS v${i}`); args.push(...a); });
  if (!views.length) return c.json([]);
  const where = ge === "live" || ge === "dev" ? " WHERE t.game_env = ?" : "";
  if (where) args.push(ge);
  const r = await c.env.DB.prepare(`SELECT ${cols.join(", ")} FROM tickets t${where}`).bind(...(args as any[])).first<Record<string, number>>();
  return c.json(views.map((v, i) => ({ key: v.key, id: v.id, name: v.name, alert: !!v.alert, count: r?.[`v${i}`] ?? 0 })));
});

// ── 뷰 관리 (관리자): 이름 · 보기 조건 · 순서 · 표시
api.get("/views/all", adminOnly, async (c) => c.json((await listViews(c.env, true)).map((v) => ({ ...v, conditions: parseConditions(v.conditions) }))));
api.post("/views/preview", async (c) => {   // 편집 중인 조건에 맞는 진행 건수 미리보기
  const [w, a] = conditionsSql(parseConditions((await c.req.json()).conditions), c.get("agent").email, await getSettings(c.env));
  const r = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM tickets t WHERE ${w}`).bind(...(a as any[])).first<{ n: number }>();
  return c.json({ count: r?.n ?? 0 });
});
const viewBody = (b: any) => ({ name: String(b.name || "").trim().slice(0, 40), conditions: JSON.stringify(parseConditions(b.conditions)), active: b.active === false ? 0 : 1, alert: b.alert ? 1 : 0 });
api.post("/views", adminOnly, async (c) => {
  const v = viewBody(await c.req.json());
  if (!v.name) return c.json({ error: "name_required" }, 400);
  const mx = await c.env.DB.prepare("SELECT COALESCE(MAX(sort), 0) AS m FROM views").first<{ m: number }>();
  const r = await c.env.DB.prepare("INSERT INTO views (name, conditions, active, alert, sort) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind(v.name, v.conditions, v.active, v.alert, (mx?.m ?? 0) + 10).first<{ id: number }>();
  await c.env.DB.prepare("UPDATE views SET key = ? WHERE id = ?").bind(`v${r!.id}`, r!.id).run();
  return c.json({ ok: true, id: r!.id, key: `v${r!.id}` });
});
api.put("/views/order", adminOnly, async (c) => {
  const ids: number[] = ((await c.req.json()).ids || []).map(Number).filter(Number.isFinite).slice(0, 100);
  if (ids.length) await c.env.DB.batch(ids.map((id, i) => c.env.DB.prepare("UPDATE views SET sort = ? WHERE id = ?").bind((i + 1) * 10, id)));
  return c.json({ ok: true });
});
api.put("/views/:id", adminOnly, async (c) => {
  const b = await c.req.json();
  const cur = await c.env.DB.prepare("SELECT * FROM views WHERE id = ?").bind(Number(c.req.param("id"))).first<any>();
  if (!cur) return c.json({ error: "not_found" }, 404);
  const v = viewBody({ name: b.name ?? cur.name, conditions: b.conditions ?? cur.conditions, active: b.active ?? !!cur.active, alert: b.alert ?? !!cur.alert });
  if (!v.name) return c.json({ error: "name_required" }, 400);
  await c.env.DB.prepare("UPDATE views SET name = ?, conditions = ?, active = ?, alert = ? WHERE id = ?").bind(v.name, v.conditions, v.active, v.alert, cur.id).run();
  return c.json({ ok: true });
});
api.delete("/views/:id", adminOnly, async (c) => {
  const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM views").first<{ n: number }>();
  if ((n?.n ?? 0) <= 1) return c.json({ error: "last_view" }, 400);
  await c.env.DB.prepare("DELETE FROM views WHERE id = ?").bind(Number(c.req.param("id"))).run();
  return c.json({ ok: true });
});

api.get("/tickets", async (c) => {
  const q = c.req.query();
  const s = await getSettings(c.env);
  const view = await findView(c.env, q.view || "open") || await findView(c.env, "all");
  const [w, args] = view ? conditionsSql(parseConditions(view.conditions), c.get("agent").email, s) : ["1 = 1", []];
  const conds = [w];
  const params: unknown[] = [...args];
  for (const f of ["category", "lang", "status", "assignee", "channel", "priority", "game_env"]) {
    if (q[f]) { conds.push(`t.${f} = ?`); params.push(q[f]); }
  }
  if (q.incident) { conds.push("t.incident_id = ?"); params.push(Number(q.incident)); }
  if (q.tag) { conds.push("EXISTS (SELECT 1 FROM json_each(t.labels) WHERE value = ?)"); params.push(q.tag); }
  if (q.q) {
    conds.push("(t.usn = ? OR t.email LIKE ? OR t.subject LIKE ? OR CAST(t.id AS TEXT) = ? OR t.id IN (SELECT ticket_id FROM messages WHERE body LIKE ?))");
    params.push(q.q, `%${q.q}%`, `%${q.q}%`, q.q, `%${q.q}%`);
  }
  const sortCol = ({ created: "created_at", updated: "updated_at", id: "id" } as Record<string, string>)[q.sort] || "updated_at";
  const dir = q.dir === "asc" ? "ASC" : "DESC";
  const page = Math.max(1, Number(q.page || 1));
  const { results } = await c.env.DB.prepare(
    `SELECT t.id, t.usn, t.email, t.channel, t.lang, t.subject, t.category, t.priority, t.status, t.assignee, t.is_incident, t.incident_id, t.game_env,
            t.labels, t.attrs, t.created_at, t.updated_at, t.first_response_at, t.last_reply_by, c.fields AS contact_fields
     FROM tickets t LEFT JOIN contacts c ON c.id = t.contact_id
     WHERE ${conds.join(" AND ")} ORDER BY t.${sortCol} ${dir} LIMIT 50 OFFSET ?`,
  ).bind(...(params as any[]), (page - 1) * 50).all();
  return c.json(results);
});

api.get("/tickets/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const db = c.env.DB;
  // 티켓·대화·이력·이전 문의·묶인 문의·유저를 DB 한 번 왕복으로
  const [tq, msgs, events, others, children, contact] = await db.batch([
    db.prepare("SELECT * FROM tickets WHERE id = ?").bind(id),
    db.prepare(`SELECT m.*, a.name AS agent_name, a.email AS agent_email FROM messages m LEFT JOIN agents a ON a.id = m.agent_id WHERE m.ticket_id = ? ORDER BY m.id`).bind(id),
    db.prepare("SELECT * FROM ticket_events WHERE ticket_id = ? ORDER BY id").bind(id),
    db.prepare("SELECT id, subject, status, category, created_at FROM tickets WHERE contact_id = (SELECT contact_id FROM tickets WHERE id = ?) AND id != ? ORDER BY id DESC LIMIT 30").bind(id, id),
    db.prepare("SELECT id, usn, lang, subject, status FROM tickets WHERE incident_id = ? ORDER BY id").bind(id),
    db.prepare("SELECT * FROM contacts WHERE id = (SELECT contact_id FROM tickets WHERE id = ?)").bind(id),
  ]);
  const t = tq.results[0] as Ticket | undefined;
  if (!t) return c.json({ error: "not found" }, 404);
  return c.json({ ticket: t, contact: contact.results[0] || null, messages: msgs.results, events: events.results, other_tickets: others.results, children: t.is_incident ? children.results : [] });
});

// 답장 / 내부 메모. 내부 메모를 '/ai 수정 방향'으로 쓰면 AI가 초안을 고쳐 새 초안으로 추가
// 상담원이 'AI 초안 만들기'를 누르면 마지막 유저 메시지 기준으로 초안 작업을 큐에 넣음
api.post("/tickets/:id/ai-draft", canWrite, async (c) => {
  const id = Number(c.req.param("id"));
  const last = await c.env.DB.prepare("SELECT id FROM messages WHERE ticket_id = ? AND sender = 'user' AND internal = 0 ORDER BY id DESC LIMIT 1").bind(id).first<{ id: number }>();
  if (!last) return c.json({ error: "no_user_message" }, 400);
  const done = await c.env.DB.prepare("SELECT id FROM messages WHERE ticket_id = ? AND kind = 'ai_draft' AND id > ? LIMIT 1").bind(id, last.id).first();
  if (done) return c.json({ error: "already" }, 409);
  await c.env.JOBS.send({ type: "ai_draft", ticket_id: id, message_id: last.id, force: true });
  return c.json({ ok: true });
});
api.post("/tickets/:id/reply", canWrite, async (c) => {
  const id = Number(c.req.param("id"));
  const { body, internal, status_after } = await c.req.json();
  if (!body?.trim()) return c.json({ error: "body required" }, 400);
  const me = c.get("agent");
  const t = await getTicket(c.env, id);
  if (!t) return c.json({ error: "not found" }, 404);
  if (!internal && !t.assignee) await updateTicket(c.env, id, me.email, { assignee: me.email });
  const mid = await cs.insertMessage(c.env, id, { sender: "agent", agentId: me.id, actor: me.email, body: body.trim(), internal: !!internal, statusAfter: status_after });
  return c.json({ ok: true, message_id: mid });
});

api.patch("/tickets/:id", canWrite, async (c) => {
  const id = Number(c.req.param("id"));
  const b = await c.req.json();
  const patch: Partial<Ticket> = {};
  for (const f of ["status", "category", "priority", "assignee"] as const) if (f in b) (patch as any)[f] = b[f] || null;
  if (patch.status === null) delete patch.status;
  return c.json(await updateTicket(c.env, id, c.get("agent").email, patch));
});

api.post("/tickets/bulk", canWrite, async (c) => {
  const { ids, patch } = await c.req.json();
  const allowed: Partial<Ticket> = {};
  for (const f of ["status", "category", "priority", "assignee"] as const) if (patch && f in patch) (allowed as any)[f] = patch[f] || null;
  for (const id of (ids || []).slice(0, 200)) {
    await updateTicket(c.env, Number(id), c.get("agent").email, allowed);
    if (patch?.add_tag || patch?.remove_tag) await setTags(c.env, Number(id), c.get("agent").email, patch.add_tag ? [patch.add_tag] : [], patch.remove_tag ? [patch.remove_tag] : []);
  }
  return c.json({ ok: true, count: (ids || []).length });
});

// 먼저 보내기 (아웃바운드) — usns: "123, 456" 또는 줄바꿈. 1명은 바로 보내고 티켓 번호를 돌려줌, 여러 명(최대 500)은 큐로
api.post("/outbound", canWrite, async (c) => {
  const b = await c.req.json();
  const usns = [...new Set(String(b.usns || "").split(/[\s,;]+/).map((x) => cs.cleanUid(x)).filter(Boolean))];
  if (!usns.length) return c.json({ error: "usn_required" }, 400);
  if (usns.length > 500) return c.json({ error: "too_many", max: 500 }, 400);
  if (!String(b.body || "").trim()) return c.json({ error: "body_required" }, 400);
  const me = c.get("agent");
  const base = { ge: b.game_env === "dev" ? "dev" : "live", lang: b.lang || "", body: String(b.body), buttonLabel: b.button_label || "", buttonUrl: b.button_url || "", noReply: !!b.no_reply, agent: { id: me.id, email: me.email } };
  if (base.buttonUrl && !/^(https?:\/\/|[a-z][a-z0-9+.-]*:\/\/)\S+$/i.test(cs.toGameLink(base.buttonUrl, c.env))) return c.json({ error: "invalid_button_url" }, 400);
  if (usns.length === 1) {
    try { return c.json({ ok: true, count: 1, ...(await cs.sendOutbound(c.env, { ...base, usn: usns[0] })) }); }
    catch (e: any) { return c.json({ error: e?.message || "failed" }, e?.status || 500); }
  }
  const batchId = crypto.randomUUID().slice(0, 8);
  const jobs = usns.map((usn) => ({ body: { type: "outbound" as const, usn, ge: base.ge, lang: base.lang, body: base.body, button_label: base.buttonLabel, button_url: base.buttonUrl, no_reply: base.noReply, agent: base.agent, key: `${batchId}:${base.ge}:${usn}` } }));
  for (let i = 0; i < jobs.length; i += 100) await c.env.JOBS.sendBatch(jobs.slice(i, i + 100));
  return c.json({ ok: true, count: usns.length, queued: true, batch: batchId });
});

// 장애 티켓: 묶인 유저 전원에게 일괄 안내 (+선택: 일괄 해결)
api.post("/tickets/:id/incident-reply", canWrite, async (c) => {
  const id = Number(c.req.param("id"));
  const { body, solve } = await c.req.json();
  const inc = await getTicket(c.env, id);
  if (!inc?.is_incident) return c.json({ error: "not an incident" }, 400);
  if (!body?.trim()) return c.json({ error: "body required" }, 400);
  const me = c.get("agent");
  const { results } = await c.env.DB.prepare("SELECT id FROM tickets WHERE incident_id = ? AND status NOT IN ('solved','closed')").bind(id).all<{ id: number }>();
  for (const r of results) {
    await cs.insertMessage(c.env, r.id, { sender: "agent", agentId: me.id, actor: me.email, body: body.trim(), statusAfter: solve ? "solved" : "pending_user" });
  }
  await logEvent(c.env, id, me.email, "incident_broadcast", null, { count: results.length, solve: !!solve });
  if (solve) await updateTicket(c.env, id, me.email, { status: "solved" });
  return c.json({ ok: true, count: results.length });
});

// 첨부 파일 보기
api.get("/files/*", async (c) => {
  const key = decodeURIComponent(c.req.path.replace(/^\/api\/files\//, ""));
  if (!key.startsWith("att/")) return c.notFound();
  const obj = await c.env.FILES.get(key);
  if (!obj) return c.notFound();
  return new Response(obj.body, { headers: { "Content-Type": obj.httpMetadata?.contentType || "application/octet-stream", "Cache-Control": "private, max-age=300" } });
});

// 기간(from·to, KST 날짜) 자유 지정 + 언어 필터. days 는 예전 호출용
const kstDay = (d: string) => Math.floor(Date.parse(`${d}T00:00:00+09:00`) / 1000);
function reportRange(c: any) {
  const from = String(c.req.query("from") || ""), to = String(c.req.query("to") || "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to) {
    const since = kstDay(from), until = Math.min(kstDay(to) + 86400, since + 366 * 86400);
    return { since, until, label: `${from} ~ ${to}` };
  }
  const days = Math.min(366, Math.max(1, Number(c.req.query("days") || 7)));
  return { since: now() - days * 86400, until: now() + 60, label: `최근 ${days}일` };
}
api.get("/reports", async (c) => {
  const { since, until, label } = reportRange(c);
  const lang = ["ja", "zh-hant", "zh-hans", "ko", "en"].includes(String(c.req.query("lang"))) ? String(c.req.query("lang")) : "";
  const W = `created_at >= ?1 AND created_at < ?2 AND is_incident = 0 ${lang ? "AND lang = ?3" : ""}`;
  const q = (sql: string) => c.env.DB.prepare(sql).bind(...[since, until, ...(lang ? [lang] : [])]).all();
  const days = Math.round((until - since) / 86400);
  // 이전 같은 길이 기간(유형별 증감), 날짜×유형(쌓은 세로 막대)
  const pSince = since - (until - since);
  const PW = `created_at >= ?1 AND created_at < ?2 AND is_incident = 0 ${lang ? "AND lang = ?3" : ""}`;
  const [byCat, byLang, byDay, kpi, prevCat, dayCat] = await Promise.all([
    q(`SELECT category, COUNT(*) AS n FROM tickets WHERE ${W} GROUP BY category ORDER BY n DESC`),
    c.env.DB.prepare("SELECT lang, COUNT(*) AS n FROM tickets WHERE created_at >= ?1 AND created_at < ?2 AND is_incident = 0 GROUP BY lang ORDER BY n DESC").bind(since, until).all(),   // 언어 탭 건수 (언어 필터와 무관)
    q(`SELECT date(created_at, 'unixepoch', '+9 hours') AS d, COUNT(*) AS n FROM tickets WHERE ${W} GROUP BY d ORDER BY d`),
    q(`SELECT COUNT(*) AS total,
        AVG(CASE WHEN first_response_at IS NOT NULL THEN first_response_at - created_at END) AS avg_first_response_sec,
        AVG(CASE WHEN solved_at IS NOT NULL THEN solved_at - created_at END) AS avg_resolution_sec,
        SUM(CASE WHEN labels LIKE '%"auto_replied"%' THEN 1 ELSE 0 END) AS auto_replied,
        AVG(csat) AS avg_csat, COUNT(csat) AS csat_count
      FROM tickets WHERE ${W}`),
    c.env.DB.prepare(`SELECT category, COUNT(*) AS n FROM tickets WHERE ${PW} GROUP BY category`).bind(...[pSince, since, ...(lang ? [lang] : [])]).all(),
    q(`SELECT date(created_at, 'unixepoch', '+9 hours') AS d, category, COUNT(*) AS n FROM tickets WHERE ${W} GROUP BY d, category ORDER BY d`),
  ]);
  return c.json({ days, label, lang, kpi: (kpi as any).results?.[0] || {}, by_category: byCat.results, by_lang: byLang.results, by_day: byDay.results,
    prev_by_category: prevCat.results, by_day_category: dayCat.results });
});
// 주요 문의 요약 (AI) — 같은 기간·언어 조건, 버튼을 눌렀을 때만 (10분 캐시)
api.post("/reports/summary", async (c) => {
  const { since, until, label } = reportRange(c);
  const lang = ["ja", "zh-hant", "zh-hans", "ko", "en"].includes(String(c.req.query("lang"))) ? String(c.req.query("lang")) : "";
  if (!c.env.ANTHROPIC_API_KEY && !c.env.OPENAI_API_KEY) return c.json({ error: "ai_key_missing" }, 400);
  try { return c.json(await cs.reportSummary(c.env, { since, until, lang, label: label + (lang ? ` · ${lang}` : "") })); }
  catch (e: any) { return c.json({ error: String(e?.message || e).slice(0, 200) }, 500); }
});

api.get("/meta", async (c) => {
  const db = c.env.DB;
  // 유형·에이전트·태그·유저 필드는 DB 한 번 왕복, 설정은 캐시
  const [[cats, agents, tags, fields], settings] = await Promise.all([db.batch([
    db.prepare("SELECT * FROM categories ORDER BY sort"),
    db.prepare("SELECT id, email, name, public_name, role, langs, active, status, invited_by, invited_at, joined_at FROM agents ORDER BY active DESC, id"),
    db.prepare(`SELECT g.*, (SELECT COUNT(*) FROM tickets t, json_each(t.labels) j WHERE j.value = g.name AND t.status IN ('new','open','pending_user')) AS open_count
                FROM tags g ORDER BY g.system, g.name`),
    db.prepare("SELECT * FROM user_fields ORDER BY sort, key"),
  ]), getSettings(c.env)]);
  const S = { ...settings };
  const settingsOut = S as any;
  delete settingsOut.cs;
  delete settingsOut.integration;
  delete settingsOut.secrets;
  delete settingsOut.setup;
  return c.json({ categories: cats.results, agents: agents.results, settings: settingsOut, tags: tags.results, fields: fields.results, environment: c.env.ENVIRONMENT || "local" });
});

api.put("/settings", adminOnly, async (c) => {
  const b = (await c.req.json()) as Record<string, string>;
  const allowed = ["ui_lang", "auto_solve_hours", "auto_close_days", "incident_threshold", "incident_window_min", "sla_first_response_hours", "kb", "persona_names", "reply_templates", "locale_routing", "lang_routing"];
  for (const [k, v] of Object.entries(b)) {
    if (k === "ui_lang" && v !== "en" && v !== "ko") continue;
    if (allowed.includes(k)) { await c.env.DB.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(k, String(v)).run(); invalidateSettings(); }
  }
  const s: any = { ...(await getSettings(c.env)) };   // 캐시 객체를 건드리지 않게 복사
  delete s.cs; delete s.integration; delete s.secrets; delete s.setup;
  return c.json(s);
});

api.put("/categories/:code", adminOnly, async (c) => {
  const b = await c.req.json();
  await c.env.DB.prepare(
    `INSERT INTO categories (code, name_ko, sensitive, sort) VALUES (?, ?, ?, ?)
     ON CONFLICT(code) DO UPDATE SET name_ko = excluded.name_ko, sensitive = excluded.sensitive, sort = excluded.sort`,
  ).bind(c.req.param("code"), b.name_ko, b.sensitive ? 1 : 0, Number(b.sort || 0)).run();
  return c.json({ ok: true });
});

// 미배정 진행 중 문의를 지금 팀원 배정 언어 기준으로 다시 자동 배정 (배정 언어를 바꾼 뒤)
api.post("/agents/reassign", adminOnly, async (c) => {
  const { results } = await c.env.DB.prepare("SELECT * FROM tickets WHERE status IN ('new','open') AND assignee IS NULL AND is_incident = 0 ORDER BY id").all<Ticket>();
  let n = 0;
  for (const t of results) { await autoAssign(c.env, t); if ((await getTicket(c.env, t.id))?.assignee) n++; }
  return c.json({ ok: true, checked: results.length, assigned: n });
});

// 문의 유형 태그명(코드) 바꾸기. 게임 클라가 옛 코드로 열어도 되도록 별칭(categoryAliases)을 남김
const CODE_RE = /^[a-z][a-z0-9_]{1,29}$/;
api.post("/categories/:code/rename", adminOnly, async (c) => {
  const from = c.req.param("code");
  const to = String((await c.req.json()).to || "").trim();
  if (!CODE_RE.test(to)) return c.json({ error: "bad_code" }, 400);
  if (to === from) return c.json({ ok: true });
  const db = c.env.DB;
  const set = cs.settingsOf(c.env);
  const S = structuredClone(await set.load());
  if (await db.prepare("SELECT 1 FROM categories WHERE code = ?").bind(to).first() || S.form.categories.some((x: any) => x.id === to)) return c.json({ error: "exists" }, 409);
  await db.batch([
    db.prepare("UPDATE categories SET code = ? WHERE code = ?").bind(to, from),
    db.prepare("UPDATE tickets SET category = ? WHERE category = ?").bind(to, from),
    db.prepare("UPDATE macros SET category = ? WHERE category = ?").bind(to, from),
    db.prepare("UPDATE ticket_events SET before_val = ? WHERE action = 'category' AND before_val = ?").bind(to, from),
    db.prepare("UPDATE ticket_events SET after_val = ? WHERE action = 'category' AND after_val = ?").bind(to, from),
  ]);
  for (const k of S.form.categories) if (k.id === from) k.id = to;
  for (const r of S.autoReply.rules) if (r.category === from) r.category = to;
  const al: Record<string, string> = { ...(S.categoryAliases || {}) };
  for (const [k, v] of Object.entries(al)) if (v === from) al[k] = to;
  al[from] = to; delete al[to];
  S.categoryAliases = al;
  await set.save(S); invalidateSettings();
  return c.json({ ok: true, aliases: al });
});

api.put("/agents/:email", adminOnly, async (c) => {
  const b = await c.req.json();
  const email = c.req.param("email").toLowerCase();
  const before = await c.env.DB.prepare("SELECT active FROM agents WHERE email = ?").bind(email).first<{ active: number }>();
  await c.env.DB.prepare(
    `INSERT INTO agents (email, name, public_name, role, langs, active) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET name = excluded.name, public_name = excluded.public_name, role = excluded.role, langs = excluded.langs, active = excluded.active`,
  ).bind(email, String(b.name || email.split("@")[0]).slice(0, 40), b.public_name ? String(b.public_name).slice(0, 30) : null,
    ["admin", "agent", "viewer"].includes(b.role) ? b.role : "agent", String(b.langs ?? "").replace(/\s/g, ""), b.active === false ? 0 : 1).run();
  // 비활성으로 바꾸면 로그인 중인 세션도 바로 끊음
  if (before?.active && b.active === false) {
    const a = await c.env.DB.prepare("SELECT id FROM agents WHERE email = ?").bind(email).first<{ id: number }>();
    if (a) await endAllSessions(c.env, a.id);
  }
  return c.json({ ok: true });
});

// 팀원 초대: 상담사 등록(초대됨) + 초대 링크 (메일 서버 없이 안내문을 복사해 전달)
api.post("/agents/invite", adminOnly, async (c) => {
  const b = await c.req.json();
  const email = String(b.email || "").trim().toLowerCase();
  if (!isEmail(email)) return c.json({ error: "bad_email" }, 400);
  const exists = await c.env.DB.prepare("SELECT status, active FROM agents WHERE email = ?").bind(email).first<{ status: string; active: number }>();
  if (exists && exists.status === "active" && exists.active) return c.json({ error: "already_member" }, 409);
  const me = c.get("agent");
  const name = String(b.name || email.split("@")[0]).trim().slice(0, 40);
  const role = ["admin", "agent", "viewer"].includes(b.role) ? b.role : "agent";
  await c.env.DB.prepare(
    `INSERT INTO agents (email, name, public_name, role, langs, active, status, invited_by, invited_at) VALUES (?, ?, ?, ?, ?, 1, 'invited', ?, unixepoch())
     ON CONFLICT(email) DO UPDATE SET name = excluded.name, public_name = excluded.public_name, role = excluded.role, langs = excluded.langs,
       active = 1, status = 'invited', invited_by = excluded.invited_by, invited_at = excluded.invited_at`,
  ).bind(email, name, b.public_name ? String(b.public_name).slice(0, 30) : null, role, String(b.langs || "").replace(/\s/g, ""), me.email).run();
  const a = await c.env.DB.prepare("SELECT id FROM agents WHERE email = ?").bind(email).first<{ id: number }>();
  const link = await issueLink(c.env, a!.id, c.env.APP_URL || new URL(c.req.url).origin);
  const service = parseJ((await getSettings(c.env)).brand).name || "K Desk";
  return c.json({ ok: true, email, link, invite_text: inviteText({ name, inviter: me.name, role, link, service, lang: uiLangOf(await getSettings(c.env)) }) });
});
// 비밀번호 재설정 링크 (팀원이 비밀번호를 잊었을 때, 초대 링크를 다시 만들 때)
api.post("/agents/:email/link", adminOnly, async (c) => {
  const a = await c.env.DB.prepare("SELECT * FROM agents WHERE email = ?").bind(c.req.param("email").toLowerCase()).first<any>();
  if (!a) return c.json({ error: "not_found" }, 404);
  const link = await issueLink(c.env, a.id, c.env.APP_URL || new URL(c.req.url).origin);
  const service = parseJ((await getSettings(c.env)).brand).name || "K Desk";
  return c.json({ ok: true, link, invite_text: inviteText({ name: a.name, inviter: c.get("agent").name, role: a.role, link, service, reset: !!a.password_hash, lang: uiLangOf(await getSettings(c.env)) }) });
});

// 초대 취소 (아직 비밀번호를 정하지 않은 초대만)
api.delete("/agents/:email", adminOnly, async (c) => {
  const email = c.req.param("email").toLowerCase();
  const a = await c.env.DB.prepare("SELECT status FROM agents WHERE email = ?").bind(email).first<{ status: string }>();
  if (!a) return c.json({ error: "not_found" }, 404);
  if (a.status !== "invited") return c.json({ error: "only_invited" }, 400);
  await c.env.DB.prepare("DELETE FROM agents WHERE email = ? AND status = 'invited'").bind(email).run();
  return c.json({ ok: true });
});

/* ───────── 답변 매크로 ───────── */
const MACRO_LANGS = ["ja", "zh-hant", "en", "ko"];
api.get("/macros", async (c) => {
  const all = c.req.query("all") === "1" && c.get("agent").role === "admin";
  const { results } = await c.env.DB.prepare(`SELECT * FROM macros ${all ? "" : "WHERE active = 1"} ORDER BY folder, sort, id`).all();
  return c.json(results);
});
async function saveMacro(env: Env, id: number | null, b: any, actor: string) {
  const bodies: Record<string, string> = {};
  for (const l of MACRO_LANGS) if (typeof b.bodies?.[l] === "string" && b.bodies[l].trim()) bodies[l] = b.bodies[l].replace(/\r/g, "").slice(0, 4000);
  const name = String(b.name || "").trim().slice(0, 60);
  if (!name) throw Object.assign(new Error("name_required"), { status: 400 });
  if (!Object.keys(bodies).length) throw Object.assign(new Error("body_required"), { status: 400 });
  const vals = [name, String(b.folder || "").trim().slice(0, 30), b.category || null, JSON.stringify(bodies),
    ["pending_user", "solved", "open"].includes(b.status_after) ? b.status_after : null,
    JSON.stringify((Array.isArray(b.add_tags) ? b.add_tags : []).map(String).filter((t: string) => TAG_RE.test(t)).slice(0, 5)),
    b.active === false ? 0 : 1, Number(b.sort || 0)];
  if (id) await env.DB.prepare(`UPDATE macros SET name=?, folder=?, category=?, bodies=?, status_after=?, add_tags=?, active=?, sort=?, updated_at=unixepoch() WHERE id=?`).bind(...vals, id).run();
  else id = (await env.DB.prepare(`INSERT INTO macros (name, folder, category, bodies, status_after, add_tags, active, sort, created_by) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id`).bind(...vals, actor).first<{ id: number }>())!.id;
  return id;
}
api.post("/macros", adminOnly, async (c) => {
  try { return c.json({ ok: true, id: await saveMacro(c.env, null, await c.req.json(), c.get("agent").email) }); }
  catch (e: any) { return c.json({ error: e.message }, e.status || 500); }
});
api.put("/macros/:id", adminOnly, async (c) => {
  try { return c.json({ ok: true, id: await saveMacro(c.env, Number(c.req.param("id")), await c.req.json(), c.get("agent").email) }); }
  catch (e: any) { return c.json({ error: e.message }, e.status || 500); }
});
api.delete("/macros/:id", adminOnly, async (c) => {
  await c.env.DB.prepare("DELETE FROM macros WHERE id = ?").bind(Number(c.req.param("id"))).run();
  return c.json({ ok: true });
});
api.post("/macros/:id/used", canWrite, async (c) => {
  await c.env.DB.prepare("UPDATE macros SET use_count = use_count + 1 WHERE id = ?").bind(Number(c.req.param("id"))).run();
  return c.json({ ok: true });
});

/* ───────── 태그 ───────── */
const TAG_RE = /^[\p{L}\p{N}_-]{1,30}$/u;
async function setTags(env: Env, id: number, actor: string, add: string[], remove: string[]) {
  const t = await getTicket(env, id);
  if (!t) return null;
  const cur: string[] = JSON.parse(t.labels || "[]");
  const set = new Set(cur);
  for (const x of add) if (TAG_RE.test(x)) {
    set.add(x);
    await env.DB.prepare("INSERT INTO tags (name) VALUES (?) ON CONFLICT(name) DO NOTHING").bind(x).run();
  }
  for (const x of remove) set.delete(x);
  // 언어 태그는 하나만 — 새 언어 태그를 붙이면 담당 언어(lang)를 그걸로 바꾸고 다른 언어 태그는 뗌
  const newLang = add.find((x) => LANG_TAGS.includes(x) && x !== t.lang);
  if (newLang) for (const l of LANG_TAGS) if (l !== newLang) set.delete(l);
  const next = [...set];
  if (next.join("|") === cur.join("|")) return next;
  await env.DB.prepare("UPDATE tickets SET labels = ?, updated_at = unixepoch() WHERE id = ?").bind(JSON.stringify(next), id).run();
  const added = next.filter((x) => !cur.includes(x)), removed = cur.filter((x) => !next.includes(x));
  await logEvent(env, id, actor, "tags", removed.length ? removed.join(", ") : null, added.length ? added.join(", ") : null);
  if (newLang && !t.is_incident) {
    await env.DB.prepare("UPDATE tickets SET lang = ? WHERE id = ?").bind(newLang, id).run();
    await logEvent(env, id, actor, "lang", t.lang, newLang);
    // 미배정이거나 지금 담당자가 그 언어를 안 맡으면 그 언어 담당에게 다시 배정
    const cur = t.assignee ? await env.DB.prepare("SELECT langs FROM agents WHERE email = ?").bind(t.assignee).first<{ langs: string }>() : null;
    const covers = cur && String(cur.langs || "").split(",").map((x) => x.trim()).includes(newLang);
    if (!covers) {
      if (t.assignee) await env.DB.prepare("UPDATE tickets SET assignee = NULL WHERE id = ?").bind(id).run();
      await autoAssign(env, { ...t, lang: newLang, assignee: null, labels: JSON.stringify(next) } as Ticket);
      const after = await getTicket(env, id);
      if (t.assignee && !after?.assignee) await env.DB.prepare("UPDATE tickets SET assignee = ? WHERE id = ? AND assignee IS NULL").bind(t.assignee, id).run();   // 새 언어 담당이 없으면 원래 담당 유지
    }
  }
  return next;
}
const LANG_TAGS = ["ja", "zh-hant", "zh-hans", "en", "ko"];
api.post("/tickets/:id/tags", canWrite, async (c) => {
  const b = await c.req.json();
  const r = await setTags(c.env, Number(c.req.param("id")), c.get("agent").email, (b.add || []).map(String), (b.remove || []).map(String));
  return r ? c.json({ ok: true, labels: r }) : c.json({ error: "not found" }, 404);
});
api.put("/tags/:name", adminOnly, async (c) => {
  const name = c.req.param("name");
  if (!TAG_RE.test(name)) return c.json({ error: "bad_tag" }, 400);
  const b = await c.req.json();
  const color = /^#[0-9a-fA-F]{6}$/.test(b.color || "") ? b.color : "#2563eb";
  await c.env.DB.prepare(`INSERT INTO tags (name, color, description) VALUES (?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET color = excluded.color, description = excluded.description`).bind(name, color, String(b.description || "").slice(0, 100)).run();
  return c.json({ ok: true });
});
// 태그 이름 바꾸기 — 붙어 있는 티켓, 매크로의 '보낸 뒤 태그', 이력, AI 지침 태그까지 함께
api.post("/tags/:name/rename", adminOnly, async (c) => {
  const from = c.req.param("name");
  const to = String((await c.req.json()).to || "").trim().replace(/\s+/g, "_");
  if (!TAG_RE.test(to)) return c.json({ error: "bad_tag" }, 400);
  if (to === from) return c.json({ ok: true });
  const db = c.env.DB;
  const g = await db.prepare("SELECT system FROM tags WHERE name = ?").bind(from).first<{ system: number }>();
  if (!g) return c.json({ error: "not_found" }, 404);
  if (g.system) return c.json({ error: "system_tag" }, 400);
  if (await db.prepare("SELECT 1 FROM tags WHERE name = ?").bind(to).first()) return c.json({ error: "exists" }, 409);
  const swap = (tbl: string, col: string) => db.prepare(
    `UPDATE ${tbl} SET ${col} = (SELECT json_group_array(CASE WHEN j.value = ? THEN ? ELSE j.value END) FROM json_each(${tbl}.${col}) j)
     WHERE EXISTS (SELECT 1 FROM json_each(${tbl}.${col}) WHERE value = ?)`).bind(from, to, from);
  await db.batch([
    db.prepare("INSERT INTO tags (name, color, description, system, created_at) SELECT ?, color, description, system, created_at FROM tags WHERE name = ?").bind(to, from),
    db.prepare("DELETE FROM tags WHERE name = ?").bind(from),
    swap("tickets", "labels"),
    swap("macros", "add_tags"),
    db.prepare("UPDATE ticket_events SET after_val = ? WHERE action = 'tags' AND after_val = ?").bind(to, from),
    db.prepare("UPDATE ticket_events SET before_val = ? WHERE action = 'tags' AND before_val = ?").bind(to, from),
  ]);
  const set = cs.settingsOf(c.env);
  const S = structuredClone(await set.load());
  let changed = false;
  for (const r of S.autoReply.rules) if ((r.tags || []).includes(from)) { r.tags = r.tags.map((x: string) => (x === from ? to : x)); changed = true; }
  if (changed) { await set.save(S); invalidateSettings(); }
  return c.json({ ok: true });
});
api.delete("/tags/:name", adminOnly, async (c) => {
  const name = c.req.param("name");
  const g = await c.env.DB.prepare("SELECT system FROM tags WHERE name = ?").bind(name).first<{ system: number }>();
  if (!g) return c.json({ error: "not_found" }, 404);
  if (g.system) return c.json({ error: "system_tag" }, 400);
  // 붙어 있는 티켓에서도 제거
  await c.env.DB.prepare(`UPDATE tickets SET labels = (SELECT COALESCE(json_group_array(j.value), '[]') FROM json_each(tickets.labels) j WHERE j.value != ?)
    WHERE EXISTS (SELECT 1 FROM json_each(tickets.labels) WHERE value = ?)`).bind(name, name).run();
  await c.env.DB.prepare("DELETE FROM tags WHERE name = ?").bind(name).run();
  return c.json({ ok: true });
});

/* ───────── 유저 필드 ───────── */
const FIELD_RE = /^[a-z][a-z0-9_]{1,29}$/;
api.put("/fields/:key", adminOnly, async (c) => {
  const key = c.req.param("key");
  if (!FIELD_RE.test(key)) return c.json({ error: "bad_key" }, 400);
  const b = await c.req.json();
  const cur = await c.env.DB.prepare("SELECT * FROM user_fields WHERE key = ?").bind(key).first<any>();
  const type = ["text", "number", "select", "checkbox", "date"].includes(b.type) ? b.type : (cur?.type || "text");
  const options = Array.isArray(b.options) ? b.options.map((o: unknown) => String(o).trim().slice(0, 40)).filter(Boolean).slice(0, 30) : JSON.parse(cur?.options || "[]");
  const label = String(b.label ?? cur?.label ?? key).trim().slice(0, 30) || key;
  const clientKey = b.client_key === undefined ? (cur?.client_key ?? null) : (String(b.client_key || "").trim().slice(0, 40) || null);
  await c.env.DB.prepare(`INSERT INTO user_fields (key, label, type, options, source, show_in_list, active, sort, client_key)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET label = excluded.label, type = excluded.type, options = excluded.options, show_in_list = excluded.show_in_list,
      active = excluded.active, sort = excluded.sort, client_key = excluded.client_key`)
    .bind(key, label, type, JSON.stringify(options), cur?.source || (b.source === "system" ? "system" : "custom"),
      // 보낸 값만 바꿈 (순서만·연결만 저장할 때 다른 값이 초기화되지 않게)
      b.show_in_list === undefined ? (cur?.show_in_list ?? 0) : (b.show_in_list ? 1 : 0),
      b.active === undefined ? (cur?.active ?? 1) : (b.active === false ? 0 : 1), Number(b.sort ?? cur?.sort ?? 50), clientKey).run();
  return c.json({ ok: true });
});
api.delete("/fields/:key", adminOnly, async (c) => {
  const f = await c.env.DB.prepare("SELECT source FROM user_fields WHERE key = ?").bind(c.req.param("key")).first<{ source: string }>();
  if (!f) return c.json({ error: "not_found" }, 404);
  if (f.source === "system") return c.json({ error: "system_field" }, 400);   // 시스템 필드는 숨김(active=0)만
  await c.env.DB.prepare("DELETE FROM user_fields WHERE key = ?").bind(c.req.param("key")).run();
  return c.json({ ok: true });
});
// 상담사 입력 필드 값 저장 (티켓 화면에서) → 연락처(유저)에 저장, 티켓 이력에 남김
api.post("/tickets/:id/user-fields", canWrite, async (c) => {
  const id = Number(c.req.param("id"));
  const { key, value } = await c.req.json();
  const t = await getTicket(c.env, id);
  if (!t?.contact_id) return c.json({ error: "no_contact" }, 400);
  const f = await c.env.DB.prepare("SELECT * FROM user_fields WHERE key = ? AND source = 'custom'").bind(key).first<any>();
  if (!f) return c.json({ error: "bad_field" }, 400);
  let v: unknown = value;
  if (f.type === "number") v = value === "" || value == null ? null : Number(value);
  else if (f.type === "checkbox") v = !!value;
  else if (f.type === "select") v = JSON.parse(f.options || "[]").includes(value) ? value : null;
  else v = value == null ? null : String(value).slice(0, 500);
  const ct = await c.env.DB.prepare("SELECT fields FROM contacts WHERE id = ?").bind(t.contact_id).first<{ fields: string }>();
  const fields = JSON.parse(ct?.fields || "{}");
  const before = fields[key];
  if (v === null || v === "") delete fields[key]; else fields[key] = v;
  await c.env.DB.prepare("UPDATE contacts SET fields = ? WHERE id = ?").bind(JSON.stringify(fields), t.contact_id).run();
  await logEvent(c.env, id, c.get("agent").email, "user_field", before == null ? null : `${f.label}: ${before}`, `${f.label}: ${v ?? "(비움)"}`);
  return c.json({ ok: true, fields });
});

/* ───────── 개발 탭 (관리자): 환경 · 게임 연동 · 점검 · 작업 실패 ───────── */
api.get("/dev/overview", adminOnly, async (c) => {
  const env = c.env;
  const since = now() - 7 * 86400;
  const [integ, fields, recent, errors, devices, apps] = await Promise.all([
    getIntegration(env),
    env.DB.prepare("SELECT * FROM user_fields WHERE source = 'system' ORDER BY sort").all<any>(),
    env.DB.prepare("SELECT attrs, channel FROM tickets WHERE created_at > ? AND is_incident = 0 ORDER BY id DESC LIMIT 500").bind(since).all<{ attrs: string; channel: string }>(),
    env.DB.prepare("SELECT * FROM job_errors ORDER BY id DESC LIMIT 30").all(),
    env.DB.prepare("SELECT game_env, provider, COUNT(*) AS n, COUNT(DISTINCT contact_id) AS users FROM push_tokens GROUP BY game_env, provider").all(),
    env.DB.prepare("SELECT * FROM apps ORDER BY created_at").all(),
  ]);
  // 연동 점검: 최근 7일 접수에서 앱 버전별로 값이 들어온 비율
  const byVer: Record<string, { n: number; has: Record<string, number> }> = {};
  for (const r of recent.results) {
    const a = JSON.parse(r.attrs || "{}");
    const v = a.app_version || "(no version)";
    byVer[v] ??= { n: 0, has: {} };
    byVer[v].n++;
    for (const f of fields.results) if (a[f.key] != null && a[f.key] !== "") byVer[v].has[f.key] = (byVer[v].has[f.key] || 0) + 1;
  }
  return c.json({
    environment: env.ENVIRONMENT || "local", version: VERSION, app_url: env.APP_URL || "",
    dev_tools: devAllowed(env),
    integration: integ, secrets: secretStatus(env), secret_sources: await secretSources(env), revealable: REVEALABLE, fields: fields.results, can_edit_secrets: true,
    check: { tickets: recent.results.length, by_version: byVer },
    job_errors: errors.results, push_devices: devices.results, apps: apps.results.map(appOut),
  });
});
// 설정 내보내기/가져오기 (관리자): 개발 → 운영으로 설정 옮기기
api.get("/dev/config-export", adminOnly, async (c) => {
  const data = await exportConfig(c.env, c.req.query("integration") === "1");
  c.header("Content-Disposition", `attachment; filename="kdesk-config-${data.from}-${data.exported_at.slice(0, 10)}.json"`);
  return c.json(data);
});
api.get("/dev/config-sections", adminOnly, (c) => c.json({ sections: SECTIONS.map((k) => ({ key: k, label: SECTION_LABEL[k] })) }));
api.post("/dev/config-import", adminOnly, async (c) => {
  const b = await c.req.json<any>();
  const sections = (Array.isArray(b.sections) ? b.sections : SECTIONS).filter((x: any) => (SECTIONS as readonly string[]).includes(x));
  try {
    const r = await importConfig(c.env, b.file, sections, b.mode === "replace" ? "replace" : "merge", b.dry_run !== false, !!b.include_integration);
    if (!r.dry_run) { invalidateSettings(); invalidateViews(); }
    return c.json(r);
  } catch (e: any) { return c.json({ error: e.message === "bad_file" ? "bad_file" : "import_failed", detail: String(e.message || e) }, 400); }
});
api.put("/dev/integration", adminOnly, async (c) => {
  try { return c.json(await saveIntegration(c.env, await c.req.json())); }
  catch (e: any) { return c.json({ error: e.message }, e.status || 500); }
});
// 비밀값(API 키 등)을 개발 탭에서 입력 → DB 에 저장. Worker 환경 변수로 넣은 값이 있으면 그쪽이 우선
api.put("/dev/secrets/:name", adminOnly, async (c) => {
  const name = c.req.param("name");
  if (!(EDITABLE_SECRETS as readonly string[]).includes(name)) return c.json({ error: "not_editable" }, 400);
  const b = await c.req.json();
  const value = b.generate && REVEALABLE.includes(name) ? randomSecret(32) : String(b.value ?? "").trim().slice(0, LONG_SECRETS.includes(name) ? 8000 : 500);
  // 붙여 넣은 키가 실제로 쓸 수 있는 형식인지 저장 전에 확인
  if (value && name === "FCM_SERVICE_ACCOUNT") {
    try { const sa = parseServiceAccount(value); await crypto.subtle.importKey("pkcs8", pemToDer(sa.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]); }
    catch { return c.json({ error: "bad_fcm_service_account" }, 400); }
  }
  if (value && name === "APNS_KEY") {
    try { await crypto.subtle.importKey("pkcs8", pemToDer(value), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]); }
    catch { return c.json({ error: "bad_apns_key" }, 400); }
  }
  if (value && (name === "APNS_KEY_ID" || name === "APNS_TEAM_ID") && !/^[A-Z0-9]{10}$/.test(value)) return c.json({ error: "bad_apple_id" }, 400);
  await setSecret(c.env, name, value);
  return c.json({ ok: true, removed: !value, ...(b.generate ? { value } : {}) });
});
// 게임 서버에 넣을 키(토큰 서명 키 등)는 관리자에게 다시 보여 줌
api.get("/dev/secrets/:name", adminOnly, async (c) => {
  const name = c.req.param("name");
  if (!REVEALABLE.includes(name)) return c.json({ error: "not_revealable" }, 400);
  return c.json({ name, value: c.env[name] || "" });
});
api.delete("/dev/job-errors", adminOnly, async (c) => {
  await c.env.DB.prepare("DELETE FROM job_errors").run();
  return c.json({ ok: true });
});
// 테스트 도구 (dev 환경만): 테스트 문의 만들기 · Cron 즉시 실행
api.post("/dev/test-ticket", adminOnly, async (c) => {
  if (!devAllowed(c.env)) return c.json({ error: "production" }, 403);
  const b = await c.req.json();
  const usn = cs.cleanUid(b.usn) || String(9000000 + Math.floor(Math.random() * 99999));
  const ge = b.game_env === "dev" ? "dev" : "live";
  const req = new Request(new URL("/cs/tickets", c.req.url), { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${await cs.devToken(c.env, usn, ge)}` },
    body: JSON.stringify({ category: b.category || "other", lang: b.lang || "ja", answers: [{ id: "detail", label: tr(uiLangOf(await getSettings(c.env)), "detail"), value: b.text || "Test inquiry" }],
      context: { platform: "android", app_version: "dev-test", device_model: "K Desk test", locale: b.lang === "zh-hant" ? "zh-TW" : "ja-JP" } }) });
  const res = await cs.handleCs(req, c.env);
  return c.json({ usn, ...(await res!.json() as object) }, res!.status as any);
});
// 테스트 알림: 이 유저 ID 가 등록한 기기로 지금 바로 보내 봄 (DRY RUN 설정과 상관없이 실제 발송, 결과를 기기별로)
api.post("/dev/push-test", adminOnly, async (c) => {
  const b = await c.req.json();
  const ge = b.game_env === "dev" ? "dev" : "live";
  const usn = cs.cleanUid(b.usn);
  if (!usn) return c.json({ error: "usn_required" }, 400);
  const contact = await c.env.DB.prepare("SELECT id FROM contacts WHERE identifier = ?").bind(ge === "dev" ? `qa_usn_${usn}` : `usn_${usn}`).first<{ id: number }>();
  if (!contact) return c.json({ error: "no_user" }, 404);
  const I = (await getIntegration(c.env))[ge];
  const service = parseJ((await getSettings(c.env)).brand).name || "K Desk";
  const r = await cs.sendDirect(c.env, { contactId: contact.id, ge, I, dryRun: false, title: service, body: tr(uiLangOf(await getSettings(c.env)), "push_test_body"), data: { origin: "kdesk", kdesk: "test" } });
  return c.json(r);
});
api.post("/dev/run-cron", adminOnly, async (c) => (devAllowed(c.env) ? c.json(await runCron(c.env)) : c.json({ error: "production" }, 403)));

app.route("/api", api);

/* ───────── CS 설정 페이지(/admin) API — 관리자 ───────── */
const admin = new Hono<{ Bindings: Env; Variables: Vars }>();
admin.use("*", sessionAuth, adminOnly);
const wrap = (fn: () => Promise<unknown>) => fn().then(
  (r) => Response.json(r, { headers: { "Cache-Control": "no-store" } }),
  (e: any) => Response.json({ error: e.code || "internal_error" }, { status: e.status || 500 }),
);
admin.get("/settings", (c) => wrap(() => cs.adminSettingsGet(c.env)));
admin.put("/settings", async (c) => { const b = await c.req.json(); return wrap(() => cs.adminSettingsPut(c.env, b)); });
admin.get("/avatars", (c) => wrap(() => cs.avatarsList(c.env)));
admin.put("/avatars/:name{[a-z0-9_-]{1,40}}", async (c) => { const b = await c.req.json(); return wrap(() => cs.avatarPut(c.env, c.req.param("name"), b)); });
admin.delete("/avatars/:name{[a-z0-9_-]{1,40}}", (c) => wrap(() => cs.avatarDelete(c.env, c.req.param("name"))));
// 문의 화면 설정 저장 뒤 설정 캐시 비우기
app.use("/admin/api/*", async (c, next) => { await next(); if (c.req.method !== "GET") invalidateSettings(); });
app.route("/admin/api", admin);


export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    return app.fetch(req, await withRuntime(env), ctx);
  },
  async queue(batch: MessageBatch<JobMsg>, rawEnv: Env) {
    const env = await withRuntime(rawEnv);
    for (const msg of batch.messages) {
      try {
        const b = msg.body;
        if (b.type === "ai_draft") await cs.aiDraftJob(env, b.ticket_id, b.message_id, !!b.force);
        else if (b.type === "ai_revise") await cs.aiReviseJob(env, b.ticket_id, b.message_id);
        else if (b.type === "push") await cs.pushJob(env, b.message_id);
        else if (b.type === "outbound") await cs.sendOutbound(env, { usn: b.usn, ge: b.ge, lang: b.lang, body: b.body, buttonLabel: b.button_label, buttonUrl: b.button_url, noReply: b.no_reply, agent: b.agent, key: b.key });
        msg.ack();
      } catch (e: any) {
        console.error("[job]", JSON.stringify(msg.body), e?.message, e?.detail || "");
        const b: any = msg.body;
        await env.DB.prepare("INSERT INTO job_errors (type, ticket_id, message_id, error, attempts) VALUES (?, ?, ?, ?, ?)")
          .bind(b.type, b.ticket_id ?? null, b.message_id ?? null, String(e?.message || e).slice(0, 500) + (e?.detail ? ` · ${String(e.detail).slice(0, 300)}` : ""), msg.attempts).run().catch(() => {});
        msg.retry({ delaySeconds: 30 * msg.attempts });
      }
    }
  },
  async scheduled(_ev: ScheduledController, rawEnv: Env, ctx: ExecutionContext) {
    const env = await withRuntime(rawEnv);
    ctx.waitUntil(runCron(env).then((r) => console.log("[cron]", r)));
  },
} satisfies ExportedHandler<Env, JobMsg>;

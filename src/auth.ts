// K Desk auth v1 - 상담사 로그인 (이메일 + 비밀번호, 쿠키 세션)
// 외부 로그인 서비스(Cloudflare Access 등) 없이 K Desk 안에서 처리해요.
//  · 처음 접속: 설치 마법사(/setup)에서 관리자 계정을 만듦
//  · 팀원: 관리자가 만든 초대 링크로 비밀번호를 정하고 들어옴
//  · 비밀번호 분실: 관리자가 재설정 링크를 만들어 줌 / 관리자 본인은 설치 때 받은 복구 코드로
import type { MiddlewareHandler } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { Env, Agent, Vars } from "./types";
import { canAutoLogin } from "./envguard";

export const COOKIE = "kd_sid";
const SESSION_DAYS = 30;
const PBKDF2_ITER = 100_000;   // Workers 의 PBKDF2 최대 반복 횟수

const enc = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const nowSec = () => Math.floor(Date.now() / 1000);

export async function sha256hex(s: string) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)));
  return [...d].map((x) => x.toString(16).padStart(2, "0")).join("");
}
export function randomToken(bytes = 24) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return b64(a).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function pbkdf2(password: string, salt: Uint8Array, iter: number) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256));
}
export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${PBKDF2_ITER}$${b64(salt)}$${b64(await pbkdf2(password, salt, PBKDF2_ITER))}`;
}
export async function verifyPassword(password: string, stored: string | null | undefined) {
  const [kind, iter, salt, hash] = String(stored || "").split("$");
  if (kind !== "pbkdf2" || !salt || !hash) return false;
  const got = await pbkdf2(password, unb64(salt), Number(iter));
  const want = unb64(hash);
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i];
  return diff === 0;
}
export const passwordProblem = (pw: unknown) => {
  const s = String(pw || "");
  if (s.length < 8) return "password_too_short";
  if (s.length > 200) return "password_too_long";
  return null;
};

/* ───────── 세션 ───────── */
const secureCookie = (c: any) => new URL(c.req.url).protocol === "https:";

export async function startSession(c: any, agentId: number) {
  const token = randomToken(32);
  const exp = nowSec() + SESSION_DAYS * 86400;
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO sessions (id, agent_id, expires_at) VALUES (?, ?, ?)").bind(await sha256hex(token), agentId, exp),
    c.env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(nowSec()),   // 만료된 세션 정리
  ]);
  setCookie(c, COOKIE, token, { path: "/", httpOnly: true, secure: secureCookie(c), sameSite: "Lax", maxAge: SESSION_DAYS * 86400 });
}
export async function endSession(c: any) {
  const token = getCookie(c, COOKIE);
  if (token) await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(await sha256hex(token)).run();
  deleteCookie(c, COOKIE, { path: "/" });
}
/** 비밀번호를 바꾸거나 비활성화하면 그 상담사의 모든 세션을 끊음 */
export async function endAllSessions(env: Env, agentId: number) {
  await env.DB.prepare("DELETE FROM sessions WHERE agent_id = ?").bind(agentId).run();
  invalidateAgents();
}

// 같은 Worker 인스턴스 안에서 세션 → 상담사를 15초 기억 (요청마다 DB 왕복 줄임)
const cache = new Map<string, { at: number; agent: Agent }>();
export function invalidateAgents() { cache.clear(); }

/** 쿠키 세션을 확인하고 상담사 정보를 c.var.agent 에 넣음 */
export const sessionAuth: MiddlewareHandler<{ Bindings: Env; Variables: Vars }> = async (c, next) => {
  const env = c.env;
  const token = getCookie(c, COOKIE);
  let agent: Agent | null = null;
  if (token) {
    const id = await sha256hex(token);
    const hit = cache.get(id);
    if (hit && Date.now() - hit.at < 15_000) agent = hit.agent;
    else {
      agent = await env.DB.prepare(
        "SELECT a.* FROM sessions s JOIN agents a ON a.id = s.agent_id WHERE s.id = ? AND s.expires_at > ? AND a.active = 1",
      ).bind(id, nowSec()).first<Agent>();
      if (agent) cache.set(id, { at: Date.now(), agent });
    }
  } else if (canAutoLogin(env)) {
    // 로컬 개발 전용: .dev.vars 의 DEV_AUTH_EMAIL 로 자동 로그인 (운영에서는 무시)
    const email = String(env.DEV_AUTH_EMAIL).toLowerCase();
    agent = await env.DB.prepare("SELECT * FROM agents WHERE email = ?").bind(email).first<Agent>();
    if (!agent) {
      await env.DB.prepare("INSERT INTO agents (email, name, role) VALUES (?, ?, 'admin')").bind(email, email.split("@")[0]).run();
      agent = await env.DB.prepare("SELECT * FROM agents WHERE email = ?").bind(email).first<Agent>();
    }
  }
  if (!agent || !agent.active) return c.json({ error: "unauthenticated" }, 401);
  c.set("agent", agent);
  await next();
};

export const requireRole = (...roles: Agent["role"][]): MiddlewareHandler<{ Bindings: Env; Variables: Vars }> =>
  async (c, next) => {
    if (!roles.includes(c.get("agent").role)) return c.json({ error: "forbidden" }, 403);
    await next();
  };

/* ───────── 초대·재설정 링크 ───────── */
export const INVITE_DAYS = 7;
/** 초대(또는 비밀번호 재설정) 링크를 새로 만듦. 이전 링크는 무효 */
export async function issueLink(env: Env, agentId: number, origin: string) {
  const token = randomToken(24);
  await env.DB.prepare("UPDATE agents SET invite_hash = ?, invite_expires = ? WHERE id = ?")
    .bind(await sha256hex(token), nowSec() + INVITE_DAYS * 86400, agentId).run();
  return `${origin.replace(/\/+$/, "")}/login#invite=${token}`;
}
export async function agentByLink(env: Env, token: string) {
  if (!token || token.length < 20) return null;
  return env.DB.prepare("SELECT * FROM agents WHERE invite_hash = ? AND invite_expires > ? AND active = 1")
    .bind(await sha256hex(token), nowSec()).first<Agent & { password_hash: string | null }>();
}

/* ───────── 로그인 시도 제한 ───────── */
const MAX_FAILS = 10, LOCK_MIN = 15;
export async function checkLogin(env: Env, email: string, password: string): Promise<{ agent?: Agent; error?: string }> {
  const a = await env.DB.prepare("SELECT * FROM agents WHERE email = ?").bind(email).first<any>();
  if (!a || !a.active || !a.password_hash) {
    await verifyPassword(password, `pbkdf2$${PBKDF2_ITER}$AAAA$AAAA`);   // 계정 유무가 응답 시간으로 드러나지 않게
    return { error: "invalid_login" };
  }
  if (a.locked_until && a.locked_until > nowSec()) return { error: "locked" };
  if (!(await verifyPassword(password, a.password_hash))) {
    const fails = (a.failed_logins || 0) + 1;
    await env.DB.prepare("UPDATE agents SET failed_logins = ?, locked_until = ? WHERE id = ?")
      .bind(fails >= MAX_FAILS ? 0 : fails, fails >= MAX_FAILS ? nowSec() + LOCK_MIN * 60 : null, a.id).run();
    return { error: fails >= MAX_FAILS ? "locked" : "invalid_login" };
  }
  if (a.failed_logins || a.locked_until) await env.DB.prepare("UPDATE agents SET failed_logins = 0, locked_until = NULL WHERE id = ?").bind(a.id).run();
  return { agent: a };
}

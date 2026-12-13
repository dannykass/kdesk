// K Desk views v1 - 티켓 뷰 보기 조건 → SQL (뷰 목록 10초 캐시)
// 목록 쿼리는 tickets 를 t 로 부름. 값은 항상 바인딩(?)으로 넘겨서 SQL 에 직접 넣지 않음
import type { Env } from "./types";
import { now } from "./db";

export interface Cond { field: string; op: string; value: unknown }
export interface Conditions { all: Cond[]; any: Cond[] }
export interface ViewRow { id: number; key: string; name: string; conditions: string; sort: number; active: number; alert: number }

const STATUSES = ["new", "open", "pending_user", "solved", "closed"];
const PRIORITIES = ["low", "normal", "high", "urgent"];
const arr = (v: unknown) => (Array.isArray(v) ? v : v == null || v === "" ? [] : [v]).map((x) => String(x)).slice(0, 50);
const marks = (n: number) => Array(n).fill("?").join(",");

/** 조건 하나 → [SQL, 값]. 모르는 조건은 null (무시) */
function one(c: Cond, me: string, s: Record<string, string>): [string, unknown[]] | null {
  const neg = c.op === "is_not" || c.op === "not_in" || c.op === "not_includes";
  const list = (col: string, allowed?: string[]): [string, unknown[]] | null => {
    const v = arr(c.value).filter((x) => !allowed || allowed.includes(x));
    if (!v.length) return null;
    return [`${col} ${neg ? "NOT IN" : "IN"} (${marks(v.length)})`, v];
  };
  // 유저 필드: 게임·앱 값은 티켓(attrs), 상담사 입력은 유저(contacts.fields). 키는 정규식으로 검사하고 경로도 바인딩
  if (c.field.startsWith("uf:")) {
    const key = c.field.slice(3);
    if (!/^[a-z][a-z0-9_]{1,29}$/.test(key)) return null;
    const path = `$.${key}`;
    const v = "COALESCE(json_extract(t.attrs, ?), (SELECT json_extract(cx.fields, ?) FROM contacts cx WHERE cx.id = t.contact_id))";
    const p2 = [path, path];
    const num = Number(String(c.value ?? "").replace(/,/g, ""));
    switch (c.op) {
      case "empty": return [`(${v} IS NULL OR ${v} = '')`, [...p2, ...p2]];
      case "not_empty": return [`(${v} IS NOT NULL AND ${v} != '')`, [...p2, ...p2]];
      case "gte": return Number.isFinite(num) ? [`CAST(${v} AS REAL) >= ?`, [...p2, num]] : null;
      case "lte": return Number.isFinite(num) ? [`CAST(${v} AS REAL) <= ?`, [...p2, num]] : null;
      case "eq": return [`CAST(${v} AS TEXT) = ?`, [...p2, String(c.value ?? "")]];
      case "neq": return [`(${v} IS NULL OR CAST(${v} AS TEXT) != ?)`, [...p2, ...p2, String(c.value ?? "")]];
      case "contains": return [`CAST(${v} AS TEXT) LIKE ?`, [...p2, `%${String(c.value ?? "")}%`]];
      default: return null;
    }
  }
  switch (c.field) {
    case "status": return list("t.status", STATUSES);
    case "priority": return list("t.priority", PRIORITIES);
    case "category": return list("t.category");
    case "lang": return list("t.lang");
    case "channel": return list("t.channel");
    case "game_env": return list("t.game_env", ["live", "dev"]);
    case "assignee": {
      const v = String(c.value ?? "");
      if (v === "none") return [neg ? "t.assignee IS NOT NULL" : "t.assignee IS NULL", []];
      const who = v === "me" ? me : v.toLowerCase();
      return [neg ? "(t.assignee IS NULL OR t.assignee != ?)" : "t.assignee = ?", [who]];
    }
    case "tag": {
      const v = arr(c.value);
      if (!v.length) return null;
      const q = `EXISTS (SELECT 1 FROM json_each(t.labels) WHERE value IN (${marks(v.length)}))`;
      return [neg ? `NOT ${q}` : q, v];
    }
    case "sensitive": {
      const on = c.value === true || c.value === "true";
      const q = "t.category IN (SELECT code FROM categories WHERE sensitive = 1)";
      return [on !== neg ? q : `NOT ${q}`, []];
    }
    case "incident": {
      const m: Record<string, string> = { parent: "t.is_incident = 1", not_parent: "t.is_incident = 0", child: "t.incident_id IS NOT NULL", none: "t.is_incident = 0 AND t.incident_id IS NULL" };
      const q = m[String(c.value)];
      return q ? [neg ? `NOT (${q})` : q, []] : null;
    }
    case "last_reply_by": {
      const v = String(c.value ?? "");
      if (!["ai", "agent", "user"].includes(v)) return null;
      return [neg ? "(t.last_reply_by IS NULL OR t.last_reply_by != ?)" : "t.last_reply_by = ?", [v]];
    }
    case "first_response": {
      const sla = now() - Number(s.sla_first_response_hours || 4) * 3600;
      if (c.value === "overdue") return ["t.first_response_at IS NULL AND t.created_at < ?", [sla]];
      if (c.value === "none") return ["t.first_response_at IS NULL", []];
      if (c.value === "done") return ["t.first_response_at IS NOT NULL", []];
      return null;
    }
    case "hours_since_created":
    case "hours_since_updated": {
      const h = Number(c.value);
      if (!Number.isFinite(h) || h < 0) return null;
      const col = c.field === "hours_since_created" ? "t.created_at" : "t.updated_at";
      // '~시간 넘음' = 그 시각보다 이전
      return [c.op === "less_than" ? `${col} > ?` : `${col} < ?`, [now() - Math.round(h * 3600)]];
    }
    default: return null;
  }
}

export function parseConditions(raw: unknown): Conditions {
  let o: any = raw;
  if (typeof raw === "string") { try { o = JSON.parse(raw); } catch { o = {}; } }
  const clean = (x: unknown) => (Array.isArray(x) ? x : []).filter((c: any) => c && typeof c.field === "string" && typeof c.op === "string").slice(0, 20)
    .map((c: any) => ({ field: c.field, op: c.op, value: c.value }));
  return { all: clean(o?.all), any: clean(o?.any) };
}

/** 뷰 조건 → WHERE 절 */
export function conditionsSql(cond: Conditions, me: string, s: Record<string, string>): [string, unknown[]] {
  const parts: string[] = [];
  const args: unknown[] = [];
  for (const c of cond.all) { const r = one(c, me, s); if (r) { parts.push(`(${r[0]})`); args.push(...r[1]); } }
  const anyParts: string[] = [];
  for (const c of cond.any) { const r = one(c, me, s); if (r) { anyParts.push(`(${r[0]})`); args.push(...r[1]); } }
  if (anyParts.length) parts.push(`(${anyParts.join(" OR ")})`);
  return [parts.length ? parts.join(" AND ") : "1 = 1", args];
}

let viewCache: { at: number; rows: ViewRow[] } | null = null;
export function invalidateViews() { viewCache = null; }
async function allViews(env: Env): Promise<ViewRow[]> {
  if (viewCache && Date.now() - viewCache.at < 10_000) return viewCache.rows;
  const { results } = await env.DB.prepare("SELECT * FROM views ORDER BY sort, id").all<ViewRow>();
  viewCache = { at: Date.now(), rows: results };
  return results;
}
export async function listViews(env: Env, includeHidden = false): Promise<ViewRow[]> {
  const rows = await allViews(env);
  return includeHidden ? rows : rows.filter((v) => v.active);
}
export async function findView(env: Env, key: string): Promise<ViewRow | null> {
  return (await allViews(env)).find((v) => v.key === key || String(v.id) === key) || null;
}

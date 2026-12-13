// K Desk db v1 - D1 공통 도우미 (설정 10초 캐시 · 티켓 변경 + 이력)
import type { Env, Ticket } from "./types";

export interface Category { code: string; name_ko: string; sensitive: number; sort: number }

export const now = () => Math.floor(Date.now() / 1000);

export async function logEvent(
  env: Env, ticketId: number, actor: string, action: string,
  before: unknown = null, after: unknown = null,
) {
  const s = (v: unknown) => (v === null || v === undefined ? null : typeof v === "string" ? v : JSON.stringify(v));
  await env.DB.prepare(
    "INSERT INTO ticket_events (ticket_id, actor, action, before_val, after_val) VALUES (?, ?, ?, ?, ?)",
  ).bind(ticketId, actor, action, s(before), s(after)).run();
}

export async function getTicket(env: Env, id: number) {
  return env.DB.prepare("SELECT * FROM tickets WHERE id = ?").bind(id).first<Ticket>();
}

let settingsCache: { at: number; val: Record<string, string> } | null = null;
export function invalidateSettings() { settingsCache = null; }
export async function getSettings(env: Env): Promise<Record<string, string>> {
  if (settingsCache && Date.now() - settingsCache.at < 10_000) return settingsCache.val;
  const { results } = await env.DB.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>();
  const val = Object.fromEntries(results.map((r) => [r.key, r.value]));
  Object.freeze(val);   // 받아 쓰는 쪽이 지우거나 고치면 다른 요청의 설정이 망가지므로
  settingsCache = { at: Date.now(), val };
  return val;
}

export async function getCategories(env: Env) {
  const { results } = await env.DB.prepare("SELECT * FROM categories ORDER BY sort").all<Category>();
  return results;
}

/** 필드 변경 + 이력 기록을 한 번에 */
export async function updateTicket(
  env: Env, id: number, actor: string, patch: Partial<Ticket>,
) {
  const t = await getTicket(env, id);
  if (!t) throw new Error("ticket not found");
  // 담당자가 정해지면 신규 → 진행 중 (상태를 따로 지정한 경우는 그대로)
  if (patch.assignee && !patch.status && t.status === "new") patch = { ...patch, status: "open" };
  const fields = Object.keys(patch).filter((k) => (patch as any)[k] !== (t as any)[k]) as (keyof Ticket)[];
  if (!fields.length) return t;

  const extra: Partial<Ticket> = {};
  if (patch.status === "solved" && t.status !== "solved") extra.solved_at = now();
  if (patch.status && patch.status !== "solved" && patch.status !== "closed") extra.solved_at = null;

  const all = { ...patch, ...extra, updated_at: now() } as Record<string, unknown>;
  const keys = Object.keys(all);
  await env.DB.prepare(`UPDATE tickets SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`)
    .bind(...keys.map((k) => all[k] as any), id).run();

  const actionName: Record<string, string> = { status: "status", assignee: "assigned", category: "category", priority: "priority" };
  for (const f of fields) {
    if (actionName[f]) await logEvent(env, id, actor, actionName[f], (t as any)[f], (patch as any)[f]);
  }
  return { ...t, ...all } as Ticket;
}

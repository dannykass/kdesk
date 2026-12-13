// K Desk rules v1 - 자동 배정 · 장애 묶기 · Cron (자동 해결·종료)
import type { Env, Ticket, Agent } from "./types";
import { getSettings, logEvent, now, updateTicket } from "./db";

/** 언어가 맞는 상담사 중 진행 중 티켓이 가장 적은 사람에게 배정 */
export async function autoAssign(env: Env, t: Ticket) {
  if (t.assignee || t.is_incident) return;
  const { results } = await env.DB.prepare(
    `SELECT a.email, a.langs, (SELECT COUNT(*) FROM tickets x WHERE x.assignee = a.email AND x.status IN ('new','open')) AS load
     FROM agents a WHERE a.active = 1 AND a.status IN ('active', ?1) AND a.role IN ('agent','admin') AND a.langs != '' ORDER BY load ASC, a.id ASC`,
  ).bind(env.ASSIGN_INVITED === "true" ? "invited" : "active").all<Agent & { load: number }>();
  const has = (a: Agent, l: string) => a.langs.split(",").map((s) => s.trim()).includes(l);
  let pick = results.find((a) => t.lang && has(a, t.lang));
  if (!pick && t.lang === "zh-hans") pick = results.find((a) => has(a, "en"));   // 간체 담당이 없으면 그 외(영어) 담당
  if (pick) {   // 배정 + 이력을 한 번에 (updateTicket 은 티켓을 다시 읽어서 왕복이 2번 더 듦)
    await env.DB.batch([
      // 배정되면 신규 → 진행 중
      env.DB.prepare("UPDATE tickets SET assignee = ?, status = CASE WHEN status = 'new' THEN 'open' ELSE status END, updated_at = ? WHERE id = ? AND assignee IS NULL").bind(pick.email, now(), t.id),
      env.DB.prepare("INSERT INTO ticket_events (ticket_id, actor, action, before_val, after_val) VALUES (?, 'rule:auto_assign', 'assigned', NULL, ?)").bind(t.id, pick.email),
      ...(t.status === "new" ? [env.DB.prepare("INSERT INTO ticket_events (ticket_id, actor, action, before_val, after_val) VALUES (?, 'rule:auto_assign', 'status', 'new', 'open')").bind(t.id)] : []),
    ]);
  }
}

/** 장애 감지: 짧은 시간에 같은 유형이 몰리면 부모(장애) 티켓으로 묶는다 */
export async function checkIncident(env: Env, t: Ticket): Promise<number | null> {
  if (!t.category || t.is_incident || t.incident_id) return null;
  const s = await getSettings(env);

  const win = Number(s.incident_window_min || 10) * 60;
  const threshold = Number(s.incident_threshold || 30);
  // 열린 장애 + 최근 같은 유형 건수를 쿼리 한 번에
  const q = await env.DB.prepare(
    `SELECT (SELECT id FROM tickets WHERE is_incident = 1 AND category = ?1 AND status NOT IN ('solved','closed') ORDER BY id DESC LIMIT 1) AS open_id,
            (SELECT COUNT(*) FROM tickets WHERE category = ?1 AND is_incident = 0 AND incident_id IS NULL AND created_at > ?2) AS n`,
  ).bind(t.category, now() - win).first<{ open_id: number | null; n: number }>();
  if (q?.open_id) {
    await env.DB.batch([
      env.DB.prepare("UPDATE tickets SET incident_id = ? WHERE id = ?").bind(q.open_id, t.id),
      env.DB.prepare("INSERT INTO ticket_events (ticket_id, actor, action, before_val, after_val) VALUES (?, 'rule:incident', 'incident_linked', NULL, ?)").bind(t.id, String(q.open_id)),
    ]);
    return q.open_id;
  }
  const cnt = { n: q?.n ?? 0 };
  if ((cnt?.n ?? 0) < threshold) return null;

  // 여러 요청이 동시에 기준을 넘어도 장애 티켓은 하나만: 열린 장애가 없을 때만 넣는 한 문장 (D1 은 쓰기를 한 줄로 처리)
  let inc = await env.DB.prepare(
    `INSERT INTO tickets (channel, subject, category, priority, status, is_incident)
     SELECT 'system', ?, ?, 'urgent', 'open', 1
     WHERE NOT EXISTS (SELECT 1 FROM tickets WHERE is_incident = 1 AND category = ? AND status NOT IN ('solved','closed'))
     RETURNING id`,
  ).bind(`[장애 의심] ${t.category} · ${Math.round(win / 60)}분 내 ${cnt!.n}건`, t.category, t.category).first<{ id: number }>();
  if (inc) await logEvent(env, inc.id, "rule:incident", "created", null, { linked: cnt!.n });
  else {   // 다른 요청이 방금 만들었음 → 그 장애에 묶음
    inc = await env.DB.prepare(
      "SELECT id FROM tickets WHERE is_incident = 1 AND category = ? AND status NOT IN ('solved','closed') ORDER BY id LIMIT 1",
    ).bind(t.category).first<{ id: number }>();
    if (!inc) return null;
  }
  await env.DB.prepare(
    "UPDATE tickets SET incident_id = ? WHERE category = ? AND is_incident = 0 AND incident_id IS NULL AND created_at > ?",
  ).bind(inc.id, t.category, now() - win).run();
  return inc.id;
}

/** Cron: 유저 응답 대기 → 자동 해결, 해결 → 자동 종료 */
export async function runCron(env: Env) {
  const s = await getSettings(env);
  const solveBefore = now() - Number(s.auto_solve_hours || 48) * 3600;
  const closeBefore = now() - Number(s.auto_close_days || 7) * 86400;

  const { results: toSolve } = await env.DB.prepare(
    "SELECT id FROM tickets WHERE status = 'pending_user' AND COALESCE(last_agent_msg_at, updated_at) < ? LIMIT 200",
  ).bind(solveBefore).all<{ id: number }>();
  for (const r of toSolve) await updateTicket(env, r.id, "rule:auto_solve", { status: "solved" });

  const { results: toClose } = await env.DB.prepare(
    "SELECT id FROM tickets WHERE status = 'solved' AND solved_at < ? LIMIT 200",
  ).bind(closeBefore).all<{ id: number }>();
  for (const r of toClose) await updateTicket(env, r.id, "rule:auto_close", { status: "closed" });

  return { solved: toSolve.length, closed: toClose.length };
}

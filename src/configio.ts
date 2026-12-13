// K Desk configio v1 - 설정 내보내기/가져오기: 한 K Desk 에서 만든 설정을 JSON 파일로 받아 다른 K Desk 에 넣음 (테스트용 → 운영용 등)
//   대상: 운영 설정(settings) · 문의 유형 · 태그 · 유저 필드 · 답변 템플릿(매크로) · 티켓 뷰
//   제외: 티켓·대화·유저·상담사·비밀값·설치 정보
//   게임 연동(integration)은 환경마다 달라(주소·푸시 대상) 기본으로 빼고, 체크하면 포함
import type { Env } from "./types";
import { VERSION } from "./types";

export const SECTIONS = ["settings", "categories", "tags", "user_fields", "macros", "views"] as const;
export type Section = typeof SECTIONS[number];
export const SECTION_LABEL: Record<Section, string> = {
  settings: "운영 설정 (AI 지침·채팅 SDK 문구·지식 베이스·자동 처리·인사말 등)",
  categories: "문의 유형", tags: "태그", user_fields: "유저 필드", macros: "답변 템플릿", views: "티켓 뷰",
};
const ENV_SPECIFIC_SETTINGS = ["integration"];   // 기본 제외 (include_integration=true 일 때만)
const NEVER_EXPORT = ["secrets", "app_url", "setup"];   // 비밀값·이 설치의 주소·복구 코드는 절대 옮기지 않음

const COLS: Record<Exclude<Section, "settings">, { table: string; key: string; cols: string[] }> = {
  categories: { table: "categories", key: "code", cols: ["code", "name_ko", "sensitive", "sort"] },
  tags: { table: "tags", key: "name", cols: ["name", "color", "description", "system", "created_at"] },
  user_fields: { table: "user_fields", key: "key", cols: ["key", "label", "type", "options", "source", "show_in_list", "active", "sort", "client_key"] },
  macros: { table: "macros", key: "name", cols: ["name", "folder", "category", "bodies", "status_after", "add_tags", "active", "sort", "updated_at"] },
  views: { table: "views", key: "key", cols: ["key", "name", "conditions", "sort", "active", "alert", "created_at"] },
};

export async function exportConfig(env: Env, includeIntegration = false) {
  const out: Record<string, unknown> = {};
  const { results: s } = await env.DB.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>();
  out.settings = Object.fromEntries(s.filter((r) => !NEVER_EXPORT.includes(r.key) && (includeIntegration || !ENV_SPECIFIC_SETTINGS.includes(r.key))).map((r) => [r.key, r.value]));
  for (const [sec, d] of Object.entries(COLS)) {
    out[sec] = (await env.DB.prepare(`SELECT ${d.cols.join(", ")} FROM ${d.table}`).all()).results;
  }
  return { app: "KDESK", kind: "config", version: VERSION, from: env.ENVIRONMENT || "local", exported_at: new Date().toISOString(), sections: out };
}

/** 가져오기. mode=merge: 같은 키는 덮어쓰고 나머지는 둠 / replace: 파일에 없는 항목은 지움(설정 키는 지우지 않음).
 *  dryRun 이면 바뀔 개수만 돌려줌. 전부 한 번의 batch(트랜잭션)로 — 중간에 실패하면 아무것도 안 바뀜 */
export async function importConfig(env: Env, file: any, sections: Section[], mode: "merge" | "replace", dryRun: boolean, includeIntegration = false) {
  if (!file || file.app !== "KDESK" || file.kind !== "config" || typeof file.sections !== "object") throw new Error("bad_file");
  const src = file.sections;
  const stmts: D1PreparedStatement[] = [];
  const summary: Record<string, { add: number; update: number; remove: number }> = {};

  for (const sec of sections) {
    if (!SECTIONS.includes(sec)) continue;
    const sum = { add: 0, update: 0, remove: 0 };
    if (sec === "settings") {
      const cur = Object.fromEntries((await env.DB.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>()).results.map((r) => [r.key, r.value]));
      for (const [k, v] of Object.entries(src.settings || {})) {
        if (!/^[a-z0-9_]{1,40}$/.test(k) || typeof v !== "string" || NEVER_EXPORT.includes(k)) continue;
        if (!includeIntegration && ENV_SPECIFIC_SETTINGS.includes(k)) continue;
        if (cur[k] === v) continue;
        cur[k] === undefined ? sum.add++ : sum.update++;
        stmts.push(env.DB.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(k, v));
      }
    } else {
      const d = COLS[sec];
      let rows: any[] = Array.isArray(src[sec]) ? src[sec] : [];
      // 새로 만든 뷰의 키(v<번호>)는 DB 번호라 환경마다 겹칠 수 있음 → 가져올 때 m<번호>로 (다시 가져와도 같은 키)
      if (sec === "views") rows = rows.map((r) => (r && /^v\d+$/.test(String(r.key)) ? { ...r, key: "m" + String(r.key).slice(1) } : r));
      const curRows = (await env.DB.prepare(`SELECT ${d.cols.join(", ")} FROM ${d.table}`).all<any>()).results;
      const cur = new Map(curRows.map((r) => [String(r[d.key]), r]));
      const seen = new Set<string>();
      for (const r of rows) {
        const k = r && r[d.key] != null ? String(r[d.key]) : "";
        if (!k) continue;
        seen.add(k);
        const old = cur.get(k);
        if (old && d.cols.every((c) => (old[c] ?? null) === (r[c] ?? null))) continue;
        old ? sum.update++ : sum.add++;
        const vals = d.cols.map((c) => (r[c] === undefined ? null : r[c]));
        if (sec === "macros") {   // 매크로는 이름이 고유 키가 아님 → 같은 이름이 있으면 고치고, 없으면 추가
          const rest = d.cols.filter((c) => c !== "name");
          stmts.push(old
            ? env.DB.prepare(`UPDATE macros SET ${rest.map((c) => `${c} = ?`).join(", ")} WHERE name = ?`).bind(...rest.map((c) => (r[c] === undefined ? null : r[c])), k)
            : env.DB.prepare(`INSERT INTO macros (${d.cols.join(", ")}) VALUES (${d.cols.map(() => "?").join(", ")})`).bind(...vals));
          continue;
        }
        const set = d.cols.filter((c) => c !== d.key).map((c) => `${c} = excluded.${c}`).join(", ");
        stmts.push(env.DB.prepare(`INSERT INTO ${d.table} (${d.cols.join(", ")}) VALUES (${d.cols.map(() => "?").join(", ")}) ON CONFLICT(${d.key}) DO UPDATE SET ${set}`).bind(...vals));
      }
      if (mode === "replace") {
        for (const k of cur.keys()) {
          if (seen.has(k)) continue;
          if (sec === "tags" && cur.get(k).system) continue;   // 시스템 태그는 남김
          sum.remove++;
          stmts.push(env.DB.prepare(`DELETE FROM ${d.table} WHERE ${d.key} = ?`).bind(k));
        }
      }
    }
    summary[sec] = sum;
  }
  if (!dryRun && stmts.length) await env.DB.batch(stmts);
  return { dry_run: dryRun, mode, from: file.from, version: file.version, exported_at: file.exported_at, changes: stmts.length, summary };
}

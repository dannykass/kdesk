// K Desk types v1
export const VERSION = "2.0.1";

export interface Env {
  DB: D1Database;
  JOBS: Queue<JobMsg>;
  FILES: any;              // 첨부 저장소 (R2 버킷, 없으면 KV 를 R2 처럼 감싼 것 — files.ts)
  FILES_KV?: KVNamespace;
  ASSETS: Fetcher;
  [key: string]: any; // 변수 · 비밀값 (wrangler.jsonc · 개발 탭에서 넣은 값)
}

export type JobMsg =
  | { type: "ai_draft"; ticket_id: number; message_id: number; force?: boolean }
  | { type: "ai_revise"; ticket_id: number; message_id: number }
  | { type: "push"; message_id: number }
  | { type: "outbound"; usn: string; ge: string; lang?: string; body: string; button_label?: string; button_url?: string; no_reply?: boolean; agent: { id: number; email: string }; key: string; ticket_id?: number; message_id?: number };

export interface Agent {
  id: number;
  email: string;
  name: string;
  role: "admin" | "agent" | "viewer";
  langs: string;
  active: number;
  public_name: string | null;
  status: "invited" | "active";
  prefs?: string;   // 상담사별 화면 설정 JSON (목록 열 순서 등)
}

export type Status = "new" | "open" | "pending_user" | "solved" | "closed";

export interface Ticket {
  id: number;
  contact_id: number | null;
  usn: string | null;
  email: string | null;
  channel: string;
  lang: string | null;
  subject: string | null;
  category: string | null;
  priority: string;
  status: Status;
  assignee: string | null;
  labels: string;
  attrs: string;
  incident_id: number | null;
  is_incident: number;
  csat: number | null;
  created_at: number;
  updated_at: number;
  first_response_at: number | null;
  solved_at: number | null;
  last_user_msg_at: number | null;
  last_agent_msg_at: number | null;
  last_reply_by: string | null;
}

export type Vars = { agent: Agent };

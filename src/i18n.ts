// K Desk i18n v1 - server-side text (English default, Korean optional)
// The install language (settings 'ui_lang', chosen in the setup wizard) decides the language of text the server
// writes into tickets: ticket form, AI notes, outbound subjects, invite messages, default data.
// The agent app UI language is separate (each agent picks it; see public/i18n-ko.js).
import type { Env } from "./types";

export type UiLang = "en" | "ko";
export const uiLangOf = (s: Record<string, string> | undefined): UiLang => (s?.ui_lang === "ko" ? "ko" : "en");

const STR = {
  en: {
    form_title: "[Ticket submitted]",
    sec_inquiry: "Inquiry", category: "Category",
    sec_user: "User · Device", user_id: "User ID", anonymous: "None (not logged in)", language: "Language",
    device_locale: "Device language", device: "Device", os: "OS", app_version: "App version", device_id: "Device ID", email: "Email",
    sec_entry: "Entry point", entry_source: "Opened from", note: "Note", sdk: "SDK",
    sec_ref: "Attributes (sent by the app)", sec_crumbs: "Recent actions (breadcrumbs)",
    detail: "Details",
    lang_tag_desc: "Assigned language (auto from device)",
    outbound_subject: "Sent first · ", outbound_cat: "Outbound message", outbound_tag: "Message sent first by an agent",
    no_inquiries: "No tickets in this period.",
    push_test_body: "This is a K Desk test notification.",
    ai_rule_applied_none: "📋 Guideline '{name}' applied (no reply)",
    ai_auto_sent_tpl: "🤖 Auto-reply sent ({name}, {lang}, fixed text · AI only classified)",
    ai_rule_draft_hint: "📋 Matches guideline '{name}' — click 'AI draft' if you need a draft",
    ai_rule_line: "📋 Guideline '{name}' applied ({mode})",
    ai_mode_send: "auto-send", ai_mode_none: "no reply", ai_mode_draft: "draft only",
    ai_auto_sent: "🤖 Auto-reply sent ({name}, {lang}, {src})", ai_src_tpl: "fixed text", ai_src_ai: "AI text",
    ai_needs_human: "⚠️ Needs agent review", ai_ok: "✅ Looks safe to send as a general answer",
    ai_incident: "🚨 Linked to incident #{id}. Reply to everyone from the incident ticket instead.",
    ai_anon_email: "📧 Not logged in (email) — replies are not emailed yet. Reply by email directly.",
    ai_revised: "🤖 Draft revised", ai_instruction: "Instruction", ai_changed: "Changed",
    ai_cat_auto: "🤖 Category auto-reply sent ({name}, {lang})",
    ai_tokens: "tokens",
  },
  ko: {
    form_title: "[인게임 문의 접수]",
    sec_inquiry: "문의 내용", category: "문의 유형",
    sec_user: "유저 · 기기", user_id: "유저 ID", anonymous: "없음 (비로그인 문의)", language: "언어",
    device_locale: "기기 언어", device: "기기", os: "OS", app_version: "앱 버전", device_id: "기기 ID", email: "이메일",
    sec_entry: "진입", entry_source: "열린 곳", note: "메모", sdk: "SDK",
    sec_ref: "유저 속성 (앱이 보낸 값)", sec_crumbs: "최근 행동 (브레드크럼)",
    detail: "상세 내용",
    lang_tag_desc: "담당 언어 (기기 언어로 자동)",
    outbound_subject: "먼저 보냄 · ", outbound_cat: "먼저 보낸 메시지", outbound_tag: "상담원이 먼저 보낸 메시지",
    no_inquiries: "이 기간에 문의가 없어요.",
    push_test_body: "K Desk 테스트 알림이에요.",
    ai_rule_applied_none: "📋 지침 '{name}' 적용 (답장 안 함)",
    ai_auto_sent_tpl: "🤖 자동 답장 보냄 ({name}, {lang}, 고정 문구 · 판단만 AI)",
    ai_rule_draft_hint: "📋 지침 '{name}' 해당 — 필요하면 'AI 초안 만들기'를 누르세요",
    ai_rule_line: "📋 지침 '{name}' 적용 ({mode})",
    ai_mode_send: "자동 발송 대상", ai_mode_none: "답장 안 함", ai_mode_draft: "초안만",
    ai_auto_sent: "🤖 자동 답장 보냄 ({name}, {lang}, {src})", ai_src_tpl: "고정 문구", ai_src_ai: "AI 문구",
    ai_needs_human: "⚠️ 상담원 확인 필요", ai_ok: "✅ 바로 보내도 되는 일반 안내로 판단",
    ai_incident: "🚨 장애 티켓 #{id}에 묶인 문의예요. 개별 답장 대신 장애 티켓에서 일괄 안내하세요.",
    ai_anon_email: "📧 비로그인(이메일) 문의 — 답장이 아직 이메일로 나가지 않아요. 메일로 직접 답장하세요.",
    ai_revised: "🤖 초안 수정 반영", ai_instruction: "지시", ai_changed: "변경",
    ai_cat_auto: "🤖 문의 유형 자동 답장 보냄 ({name}, {lang})",
    ai_tokens: "토큰",
  },
} as const;
export type StrKey = keyof typeof STR.en;

export function tr(lang: UiLang, key: StrKey, vars: Record<string, unknown> = {}) {
  const s: string = (STR[lang] as any)[key] ?? STR.en[key];
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}

export const LANG_LABEL: Record<UiLang, Record<string, string>> = {
  en: { ja: "Japanese (ja)", "zh-hant": "Traditional Chinese (zh-hant)", "zh-hans": "Simplified Chinese (zh-hans)", en: "English (en)", ko: "Korean (ko)" },
  ko: { ja: "일본어 (ja)", "zh-hant": "번체 중국어 (zh-hant)", "zh-hans": "간체 중국어 (zh-hans)", en: "영어 (en)", ko: "한국어 (ko)" },
};

/** Installing in Korean: translate the English default data from migrations/0001_init.sql */
export async function localizeSeeds(env: Env, lang: UiLang) {
  if (lang !== "ko") return;
  const db = env.DB;
  const up = (sql: string, ...a: unknown[]) => db.prepare(sql).bind(...a);
  const cats: [string, string][] = [["payment_inquiry", "결제 문의"], ["login_issue", "로그인 문제"], ["missing_reward", "보상 미지급"], ["complaint", "불만 접수"],
    ["game_question", "게임 문의"], ["game_error", "게임 오류"], ["other", "기타"]];
  const tags: [string, string][] = [["auto_replied", "AI·규칙이 자동 답장함"], ["unclear_content", "AI 지침: 내용 파악 불가"], ["login_basic", "AI 지침: 단순 로그인 불가"],
    ["abusive", "AI 지침: 욕설·위협"], ["ja", "담당 언어: 일본어 (자동)"], ["zh-hant", "담당 언어: 번체 중국어 (자동)"], ["en", "담당 언어: 그 외·영어 (자동)"],
    ["ko", "담당 언어: 한국어 (자동)"], ["vip", "VIP 유저 문의"], ["bug_report", "개발팀 전달 필요한 버그"], ["refund_done", "환불 처리 완료"]];
  const fields: [string, string][] = [["usn", "유저 ID"], ["email", "이메일"], ["purchase_level", "구매 레벨"], ["total_payment", "누적 결제"], ["user_level", "유저 레벨"],
    ["device_locale", "기기 언어"], ["platform", "플랫폼"], ["device_model", "기기"], ["app_version", "앱 버전"], ["country", "국가"], ["device_id", "기기 ID"],
    ["account_status", "계정 상태"], ["memo", "상담 메모"]];
  const macros: [string, string, string][] = [["Ask for more details", "추가 정보 요청", "공통"], ["Basic login help", "로그인 기본 안내", "로그인"],
    ["Checking purchase", "결제 내역 확인 중", "결제"], ["Resolved — closing", "해결 확인 후 종료", "공통"]];
  const views: [string, string][] = [["mine", "내 담당"], ["unassigned", "미배정"], ["sla", "SLA 임박"], ["sensitive", "결제·보상"], ["incidents", "장애"], ["open", "진행 중 전체"],
    ["ai_waiting", "AI 답장 후 대기"], ["pending", "유저 응답 대기"], ["solved", "해결됨"], ["closed", "종료"], ["all", "전체"]];
  await db.batch([
    ...cats.map(([c, n]) => up("UPDATE categories SET name_ko = ? WHERE code = ?", n, c)),
    ...tags.map(([t, d]) => up("UPDATE tags SET description = ? WHERE name = ?", d, t)),
    ...fields.map(([k, l]) => up("UPDATE user_fields SET label = ? WHERE key = ?", l, k)),
    up("UPDATE user_fields SET options = ? WHERE key = 'account_status'", '["정상","주의","정지"]'),
    ...macros.map(([en, ko, folder]) => up("UPDATE macros SET name = ?, folder = ? WHERE name = ?", ko, folder, en)),
    ...views.map(([k, n]) => up("UPDATE views SET name = ? WHERE key = ?", n, k)),
  ]);
}

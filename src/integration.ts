// K Desk integration v2 (v2: 게임 서버 토큰 설정 제거 — 앱 ID + 유저 ID 방식) - 게임 연동 설정 한곳 관리 (DB settings 'integration')
// LIVE·QA 앱(apps.game_env)별 답장 알림 설정
import type { Env } from "./types";
import { getSettings, invalidateSettings } from "./db";

export type GameEnv = "live" | "dev";
export const GAME_ENVS: GameEnv[] = ["live", "dev"];

/** 게임 서버별 설정 */
export type PushProvider = "off" | "direct" | "webhook" | "clevertap";
const PROVIDERS = ["off", "direct", "webhook", "clevertap"];
export interface GameProfile {
  push_provider: PushProvider; // 답장 알림 방식: off(안 보냄) · direct(FCM·APNs 직접) · webhook(우리 서버로 알림) · clevertap
  apns_bundle_id: string;     // direct: iOS 앱 번들 ID (APNs topic)
  apns_sandbox: boolean;      // direct: Xcode 로 직접 설치한 개발 빌드면 true (TestFlight·스토어 빌드는 false)
  push_webhook_url: string;   // push_provider = webhook 일 때 받을 주소
  push_event_name: string;    // CleverTap 이벤트 이름
  push_outbound_event_name: string; // 상담원이 먼저 보낸 메시지용 CleverTap 이벤트 이름
  push_mode: "event" | "direct";
  push_allow_usns: string;    // 이 USN 들에게만 푸시 (비우면 전체)
  push_dry_run: boolean;      // true 면 CleverTap 에 실제로 보내지 않고 로그만
  clevertap_region: string;   // CleverTap 리전 (sg1, in1, us1, eu1, aps3, mec1)
}
export interface Integration {
  webview_url: string;        // 클라 개발자에게 안내할 채팅 화면 주소 (SDK 는 시작할 때 이 주소를 받아 감)
  sdk_enabled: boolean;       // false 면 SDK 가 채팅 화면 대신 안내만 표시 (긴급 차단)
  sdk_unread_poll_sec: number; // SDK 가 안 읽은 답장을 확인하는 간격(초)
  link_from: string;          // 먼저 보내기 버튼 주소 바꾸기: 이 웹 주소로 시작하면
  link_to: string;            //   이 앱 딥링크로 바꿈 (예: https://event.example.com/ → mygame://)
  live: GameProfile;
  dev: GameProfile;
}

const parse = (s: string | undefined) => { try { return JSON.parse(s || "{}") || {}; } catch { return {}; } };

function profileOf(saved: any, env: Env, ge: GameEnv): GameProfile {
  const s = saved || {};
  return {
    push_provider: PROVIDERS.includes(s.push_provider) ? s.push_provider : "off",
    apns_bundle_id: typeof s.apns_bundle_id === "string" ? s.apns_bundle_id : "",
    apns_sandbox: typeof s.apns_sandbox === "boolean" ? s.apns_sandbox : false,
    push_webhook_url: typeof s.push_webhook_url === "string" ? s.push_webhook_url : "",
    push_event_name: s.push_event_name || env.CLEVERTAP_EVENT_NAME || "CS Replied",
    push_outbound_event_name: s.push_outbound_event_name || env.CLEVERTAP_OUTBOUND_EVENT_NAME || "Outbound Sent",
    push_mode: (s.push_mode || env.CLEVERTAP_PUSH_MODE || "event") === "direct" ? "direct" : "event",
    push_allow_usns: typeof s.push_allow_usns === "string" ? s.push_allow_usns : "",
    // true 면 CleverTap 에 실제로 보내지 않고 로그만
    push_dry_run: typeof s.push_dry_run === "boolean" ? s.push_dry_run : false,
    clevertap_region: s.clevertap_region || env.CLEVERTAP_REGION || "sg1",
  };
}

export async function getIntegration(env: Env): Promise<Integration> {
  const saved = parse((await getSettings(env)).integration);
  const base = (env.APP_URL || "").replace(/\/+$/, "");
  return {
    webview_url: saved.webview_url || (base ? `${base}/chat` : ""),
    sdk_enabled: typeof saved.sdk_enabled === "boolean" ? saved.sdk_enabled : true,
    sdk_unread_poll_sec: Number.isFinite(saved.sdk_unread_poll_sec) ? saved.sdk_unread_poll_sec : 0,
    link_from: typeof saved.link_from === "string" ? saved.link_from : "",
    link_to: typeof saved.link_to === "string" ? saved.link_to : "",
    live: profileOf(saved.live, env, "live"),
    dev: profileOf(saved.dev, env, "dev"),
  };
}

function cleanProfile(b: any, cur: any) {
  const next: any = { ...cur };
  if (!b || typeof b !== "object") return next;
  if (PROVIDERS.includes(b.push_provider)) next.push_provider = b.push_provider;
  if (typeof b.apns_bundle_id === "string") {
    const v = b.apns_bundle_id.trim();
    if (v && !/^[A-Za-z0-9.\-]{3,155}$/.test(v)) throw Object.assign(new Error("bad_bundle_id"), { status: 400 });
    next.apns_bundle_id = v;
  }
  if (typeof b.apns_sandbox === "boolean") next.apns_sandbox = b.apns_sandbox;
  if (typeof b.push_webhook_url === "string") {
    const v = b.push_webhook_url.trim().slice(0, 300);
    if (v && !/^https:\/\/\S+$/i.test(v)) throw Object.assign(new Error("bad_webhook_url"), { status: 400 });
    next.push_webhook_url = v;
  }
  if (typeof b.push_event_name === "string") next.push_event_name = b.push_event_name.trim().slice(0, 60);
  if (typeof b.push_outbound_event_name === "string" && b.push_outbound_event_name.trim()) next.push_outbound_event_name = b.push_outbound_event_name.trim().slice(0, 60);
  if (b.push_mode === "event" || b.push_mode === "direct") next.push_mode = b.push_mode;
  if (typeof b.push_allow_usns === "string") next.push_allow_usns = b.push_allow_usns.replace(/[^\w@.:,-]/g, "").slice(0, 500);
  if (typeof b.push_dry_run === "boolean") next.push_dry_run = b.push_dry_run;
  if (typeof b.clevertap_region === "string" && /^[a-z0-9]{2,6}$/.test(b.clevertap_region)) next.clevertap_region = b.clevertap_region;
  return next;
}

export async function saveIntegration(env: Env, b: Record<string, any>) {
  const full = await getIntegration(env);   // 옛 한 벌 설정도 서버별로 풀어서 저장
  const next: Record<string, unknown> = {
    webview_url: full.webview_url, sdk_enabled: full.sdk_enabled, sdk_unread_poll_sec: full.sdk_unread_poll_sec, link_from: full.link_from, link_to: full.link_to,
    live: cleanProfile(b.live, full.live), dev: cleanProfile(b.dev, full.dev),
  };
  if (typeof b.webview_url === "string") next.webview_url = b.webview_url.trim().slice(0, 300);
  if (typeof b.sdk_enabled === "boolean") next.sdk_enabled = b.sdk_enabled;
  if (typeof b.link_from === "string") next.link_from = b.link_from.trim().slice(0, 200);
  if (typeof b.link_to === "string") next.link_to = b.link_to.trim().slice(0, 200);
  if (b.sdk_unread_poll_sec !== undefined) { const n = Number(b.sdk_unread_poll_sec); next.sdk_unread_poll_sec = !Number.isFinite(n) ? 600 : n <= 0 ? 0 : Math.max(15, Math.min(3600, n)); }   // 0 = 주기 확인 끔
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('integration', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(JSON.stringify(next)).run();
  invalidateSettings();
  return getIntegration(env);
}

/** 서버별 비밀값 이름 (QA 는 _DEV, 비어 있으면 LIVE 값을 같이 씀 — CleverTap) */
export const secretFor = (env: Env, name: string, ge: GameEnv): string | undefined =>
  ge === "dev" ? (env[`${name}_DEV`] || env[name]) : env[name];

/** 비밀값은 화면에 값 대신 설정 여부만 */
export function secretStatus(env: Env) {
  return {
    ANTHROPIC_API_KEY: !!env.ANTHROPIC_API_KEY,
    OPENAI_API_KEY: !!env.OPENAI_API_KEY,
    CLEVERTAP_ACCOUNT_ID: !!env.CLEVERTAP_ACCOUNT_ID, CLEVERTAP_PASSCODE: !!env.CLEVERTAP_PASSCODE,
    CLEVERTAP_ACCOUNT_ID_DEV: !!env.CLEVERTAP_ACCOUNT_ID_DEV, CLEVERTAP_PASSCODE_DEV: !!env.CLEVERTAP_PASSCODE_DEV,
    CLEVERTAP: !!(env.CLEVERTAP_ACCOUNT_ID && env.CLEVERTAP_PASSCODE),
    CLEVERTAP_DEV: !!(env.CLEVERTAP_ACCOUNT_ID_DEV && env.CLEVERTAP_PASSCODE_DEV),
    PUSH_WEBHOOK_SECRET: !!env.PUSH_WEBHOOK_SECRET,
    FCM_SERVICE_ACCOUNT: !!env.FCM_SERVICE_ACCOUNT,
    APNS_KEY: !!env.APNS_KEY, APNS_KEY_ID: !!env.APNS_KEY_ID, APNS_TEAM_ID: !!env.APNS_TEAM_ID,
    APNS: !!(env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID),
  };
}

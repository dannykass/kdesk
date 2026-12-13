// K Desk secrets v3 (v3: 문의 세션 키 JWT_SECRET 은 내부용 — 화면에서 안 보임 / v2: FCM 서비스 계정 · APNs 키) - 비밀값(API 키 등)을 화면에서 입력해 DB 에 저장
// Cloudflare 를 몰라도 되도록 비밀값은 설정 > 개발 탭에서 넣고, DB(settings 'secrets')에 저장해요.
// Cloudflare 대시보드나 wrangler 로 넣은 Worker 비밀값(환경 변수)이 있으면 그쪽이 우선이에요.
// 요청·큐·Cron 시작할 때 withRuntime() 이 env 에 합쳐 주므로, 나머지 코드는 env.X 로 그대로 씀.
import type { Env } from "./types";
import { getSettings, invalidateSettings } from "./db";
import { fileStore } from "./files";

/** 화면에서 넣을 수 있는 비밀값 */
export const EDITABLE_SECRETS = [
  "ANTHROPIC_API_KEY", "OPENAI_API_KEY",
  "CLEVERTAP_ACCOUNT_ID", "CLEVERTAP_PASSCODE", "CLEVERTAP_ACCOUNT_ID_DEV", "CLEVERTAP_PASSCODE_DEV",
  "PUSH_WEBHOOK_SECRET",
  "FCM_SERVICE_ACCOUNT", "APNS_KEY", "APNS_KEY_ID", "APNS_TEAM_ID",
] as const;
/** 길이가 긴 값 (서비스 계정 JSON · .p8 키) */
export const LONG_SECRETS = ["FCM_SERVICE_ACCOUNT", "APNS_KEY"];
/** 값을 다시 보여 줘도 되는 것 (게임 서버 개발자에게 전달해야 하는 키) */
export const REVEALABLE = ["PUSH_WEBHOOK_SECRET"];

const parse = (s: string | undefined) => { try { return JSON.parse(s || "{}") || {}; } catch { return {}; } };

export async function storedSecrets(env: Env): Promise<Record<string, string>> {
  return parse((await getSettings(env)).secrets);
}

/** DB 에 저장된 비밀값·앱 주소를 env 에 합침 (Worker 환경 변수가 있으면 그게 우선) */
export async function withRuntime(raw: Env): Promise<Env> {
  const env: Env = { ...raw };
  env.__workerSecrets = Object.fromEntries(EDITABLE_SECRETS.filter((k) => !!raw[k]).map((k) => [k, true]));
  try {
    const s = await getSettings(raw);
    const sec = parse(s.secrets);
    for (const k of [...EDITABLE_SECRETS, "JWT_SECRET"]) if (!env[k] && typeof sec[k] === "string" && sec[k]) env[k] = sec[k];
    env.UI_LANG = s.ui_lang === "ko" ? "ko" : "en";
    if (!env.APP_URL && s.app_url) env.APP_URL = s.app_url;
    const integ = parse(s.integration);   // 먼저 보내기 버튼 주소 바꾸기 (desk.mjs toGameLink)
    env.LINK_FROM = integ.link_from || ""; env.LINK_TO = integ.link_to || "";
  } catch { /* 첫 배포 직후 DB 가 비어 있어도 화면은 떠야 함 */ }
  try { env.FILES = fileStore(raw) as any; } catch { /* 저장소가 없으면 첨부만 안 됨 */ }
  return env;
}

/** 어디에 저장돼 있는지 (화면 표시용) */
export async function secretSources(env: Env) {
  const sec = await storedSecrets(env);
  return Object.fromEntries(EDITABLE_SECRETS.map((k) => [k, env.__workerSecrets?.[k] ? "worker" : sec[k] ? "db" : ""]));
}

export async function setSecret(env: Env, name: string, value: string) {
  const sec = await storedSecrets(env);
  if (value) sec[name] = value; else delete sec[name];
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('secrets', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(JSON.stringify(sec)).run();
  invalidateSettings();
}

/** 랜덤 비밀값 (JWT 서명 키 등) */
export function randomSecret(bytes = 32) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

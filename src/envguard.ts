// K Desk envguard v1 - 환경 구분 (local = 내 PC 개발 / production = 배포)
import type { Env } from "./types";

export const isProd = (env: Env) => env.ENVIRONMENT !== "local";
/** 테스트 도구(테스트 토큰·테스트 문의·Cron 즉시 실행). 관리자만 쓸 수 있고, TEST_TOOLS=false 로 끌 수 있음 */
export const devAllowed = (env: Env) => !isProd(env) || env.TEST_TOOLS !== "false";
/** DEV_AUTH_EMAIL 자동 로그인은 로컬 개발에서만 */
export const canAutoLogin = (env: Env) => !isProd(env) && !!env.DEV_AUTH_EMAIL;

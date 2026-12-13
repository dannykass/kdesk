// K Desk team v2 (v2: 안내문 영어 기본 · 설치 언어가 한국어면 한국어) - 팀원 초대 안내문 (메일 서버 없이 링크를 복사해 메신저 등으로 전달)
import type { Env } from "./types";

const ROLE: Record<string, Record<string, string>> = {
  en: { admin: "an admin", agent: "an agent", viewer: "a viewer" },
  ko: { admin: "관리자", agent: "상담사", viewer: "보기 전용" },
};

export function inviteText(p: { name: string; inviter: string; role: string; link: string; service: string; reset?: boolean; lang?: string }) {
  const ko = p.lang === "ko";
  const role = (ko ? ROLE.ko : ROLE.en)[p.role] || p.role;
  if (p.reset) {
    return (ko ? [
      `${p.name}님, ${p.service} K Desk 비밀번호 재설정 링크예요.`, ``,
      `아래 링크를 열어 새 비밀번호를 정해 주세요 (7일 동안 한 번 쓸 수 있어요).`, p.link,
    ] : [
      `Hi ${p.name}, here is your ${p.service} K Desk password reset link.`, ``,
      `Open the link below to set a new password (single use, valid for 7 days).`, p.link,
    ]).join("\n");
  }
  return (ko ? [
    `${p.name}님, ${p.service} K Desk(고객 문의 관리)에 ${role}로 초대되었어요.`, ``,
    `1. 아래 링크를 열어 비밀번호를 정하면 바로 시작할 수 있어요 (7일 동안 유효).`, `   ${p.link}`,
    `2. 다음부터는 같은 주소에서 이메일과 비밀번호로 로그인하세요.`, ``,
    `초대한 사람: ${p.inviter}`,
  ] : [
    `Hi ${p.name}, you've been invited to ${p.service} K Desk (customer support) as ${role}.`, ``,
    `1. Open the link below and set your password to get started (valid for 7 days).`, `   ${p.link}`,
    `2. After that, sign in at the same address with your email and password.`, ``,
    `Invited by: ${p.inviter}`,
  ]).join("\n");
}

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
export type { Env };

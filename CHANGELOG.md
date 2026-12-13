# Changelog

## 2.0.1
- Repository: github.com/dannykass/kdesk (Deploy button and SDK install URLs)

## 2.0.0
- **Standard app integration (Helpshift-style)** — App ID + user ID, optional identity verification (`userAuthToken` = HMAC-SHA256 of the user ID with the app secret), anonymous users by device. New `POST /cs/session` (24h sessions), Apps table in the Developers tab (add, LIVE/QA, require verification, show / regenerate secret)
- **Removed Zendesk compatibility** — no more game-server JWTs, `JWT_SECRET_DEV`, user-ID prefixes or Zendesk field IDs. App values (`SetUserAttributes`, conversation metadata) become user fields automatically
- **English by default, Korean optional** — agent app, setup wizard, server texts, AI notes, seed data and docs. Language chosen at setup; per-agent override in My profile
- **Blue theme**
- Unity SDK 2.0.0: `KDeskSdk.GetInstance().Install(appId, deskUrl)`, `Login`, `Logout`, `SetUserAttributes`, `LeaveBreadcrumb`, `ShowConversation(config)`, `SetEventsListener`, `RequestUnreadMessageCount`, `RegisterPushToken`, `HandlePush` (`origin` = `kdesk`)
- Push data now includes `origin: "kdesk"`
- DB: `0001_init.sql` was rewritten (apps table, push tokens merged in). **Fresh installs only** — 1.x databases are not migrated

# 변경 기록 (한국어)

## 2.0.1
- 저장소 주소 github.com/dannykass/kdesk 로 (Deploy 버튼 · SDK 설치 주소)

## 2.0.0
- **일반적인 앱 연동 방식 (헬프쉬프트식)** — App ID + 유저 ID, 선택형 신원 확인(앱 비밀키로 유저 ID 를 HMAC-SHA256), 기기 기준 비로그인. `POST /cs/session`(24시간 세션), 개발 탭 앱 관리
- **Zendesk 호환 제거** — 게임 서버 JWT·QA 키·유저 ID 접두어·Zendesk 필드 ID 없음. 앱이 보낸 값은 유저 필드로 자동 등록
- **영어 기본 · 한국어 선택** — 설치할 때 고르고, 상담사마다 내 프로필에서 바꿈
- **블루 테마**
- Unity SDK 2.0.0 (헬프쉬프트식 API)
- DB 스키마를 새로 정리 — **새로 설치할 때만** (1.x DB 는 옮기지 않음)

## 1.1.0
- **답장 알림을 FCM · APNs 로 직접 발송** — 개발 탭에서 Firebase 서비스 계정 JSON(·APNs .p8 키)을 파일로 불러오고 "답장 알림 = FCM · APNs 직접 발송"을 고르면 끝. 게임 서버 작업 없음
- 기기 푸시 토큰 등록 API `POST/DELETE /cs/push-token`, 못 쓰는 토큰 자동 정리
- 개발 탭: 키 형식 확인, 등록된 기기 수, **테스트 알림**(기기별 성공·실패 이유)
- Unity SDK 1.1.0: `RegisterPushTokenAsync` · `UnregisterPushTokenAsync`, `Logout()` 때 토큰 자동 삭제
- DB 변경: `0002_push_tokens.sql` (배포할 때 자동 적용)

## 1.0.0
- 첫 공개 버전: 원클릭 설치(Deploy to Cloudflare) · 설치 마법사, 자체 로그인(초대 링크·복구 코드), 화면에서 비밀값 관리, 웹훅·CleverTap 답장 알림, Unity SDK

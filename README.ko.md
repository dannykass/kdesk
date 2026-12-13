# K Desk

[English](README.md)

**게임 고객 문의(CS)를 위한 오픈소스 헬프데스크.** 게임 안 고객센터 화면, 상담사용 티켓 관리, AI 답장 초안, FCM·APNs 답장 알림까지 — 서버 없이 Cloudflare 무료 플랜 위에서 돌아가요.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/dannykass/kdesk)

- **설치는 버튼 하나** — 위 버튼을 누르고 화면을 따라가면 5분 안에 내 K Desk 주소가 생겨요. 명령어·서버·DB 설정이 필요 없어요.
- **게임 안 문의 화면** — Unity SDK 로 붙이면 세로 전체 화면 채팅이 열려요. 문의 유형·질문·문구는 상담사 앱에서 바꾸면 클라 패치 없이 바로 반영돼요.
- **흔히 쓰는 SDK 연동 방식** — App ID + 유저 ID, 필요하면 게임 서버가 서명한 신원 확인 토큰 (헬프쉬프트 등과 같은 방식)
- **상담사 앱** — 티켓 뷰(조건 직접 설정), 언어별 자동 배정, 답변 매크로, 태그, 유저 필드, 장애 감지·일괄 안내, 리포트, 먼저 보내기
- **답장 알림 푸시** — Firebase(FCM)·Apple(APNs)로 K Desk 가 직접 보내요. 키 파일만 올리면 되고 게임 서버 작업이 없어요 (웹훅·CleverTap 도 선택 가능)
- **AI (선택)** — Claude 또는 OpenAI 키를 넣으면 답장 초안, 자동 답장 규칙, 문의 요약
- **언어** — 상담사 앱은 영어(기본) 또는 한국어. 유저 화면·매크로·알림은 영어·일본어·중국어 번체·한국어

---

## 설치 (5분)

준비물: **Cloudflare 계정**(무료, [가입](https://dash.cloudflare.com/sign-up))과 **GitHub 계정**. 카드 등록 없이 무료 플랜에서 돌아가요.

1. 위의 **Deploy to Cloudflare** 버튼을 눌러요.
2. Cloudflare 에 로그인하고 GitHub 를 연결해요 (처음 한 번).
3. 설정 화면에서 **SETUP_CODE** 칸에 아무 값이나 정해서 넣어요 (예: `my-desk-2026`). 다음 단계에서 한 번 입력할 설치 코드예요.
   나머지 칸(이름, DB·저장소·큐)은 그대로 두면 돼요 — 자동으로 만들어져요.
4. **Deploy** 를 누르고 1~2분 기다리면 `https://kdesk.<내 계정>.workers.dev` 같은 주소가 나와요.
5. 그 주소로 들어가면 **설치 마법사**가 떠요. 언어(한국어 선택), 설치 코드, 서비스(게임) 이름, 관리자 이메일·비밀번호를 넣으면 끝.

설치가 끝나면 **복구 코드**를 보여 줘요. 관리자 비밀번호를 잊었을 때 쓰니 꼭 적어 두세요.

> 회사 도메인(예: `cs.mygame.com`)으로 쓰고 싶으면 Cloudflare 대시보드 > Workers > kdesk > 설정 > 도메인에서 추가하면 돼요.

### 설치한 다음

| 할 일 | 어디서 |
|---|---|
| 유저 문의 화면 미리 보기 | **개발** 탭 > 테스트 도구 > 채팅 화면 열기 |
| 팀원 초대 | **설정 > 에이전트** > 초대 → 나온 안내문(링크)을 메신저로 전달 |
| 게임에 붙이기 | **개발** 탭 > App ID 와 연동 가이드 복사 → 게임 개발자에게 전달 ([자세히](docs/INTEGRATION.ko.md)) |
| AI 답장 초안 | **개발** 탭 > 비밀값에 Claude API 키 → **설정 > 채팅 SDK** 에서 AI 초안 켜기 |
| 문의 유형·질문·문구 바꾸기 | **설정 > 채팅 SDK** |
| 답장 알림(푸시) | **개발** 탭 > 비밀값에 Firebase 서비스 계정 JSON(·APNs .p8) 불러오기 → 답장 알림 = FCM · APNs 직접 발송 → 테스트 알림으로 확인 |
| 화면 언어 바꾸기 | **설정 > 내 프로필** > 화면 언어 (모두의 기본값은 설정 > 서비스 정보 > 설치 언어) |

API 키 같은 비밀값은 모두 **화면에서** 넣어요. Cloudflare 대시보드를 열 일이 거의 없어요.

---

## 게임에 붙이기

```csharp
var kdesk = KDeskSdk.GetInstance();
kdesk.Install("app_xxxxxxxxxxxx", "https://kdesk.example.workers.dev");   // App ID: 개발 탭 > 앱

// 게임 로그인 뒤 (안 하면 이 설치 기준 비로그인 유저)
kdesk.Login(new Dictionary<string, string> {
    { "userId", "12345" }, { "userName", "Alice" },
    { "userAuthToken", 게임서버가_만든_토큰 },   // 신원 확인을 켰을 때만
});
kdesk.SetUserAttributes(new Dictionary<string, object> { { "vip_level", 5 } });

kdesk.ShowConversation();                                                    // 고객센터 버튼
FirebaseMessaging.TokenReceived += (s, e) => kdesk.RegisterPushToken(e.Token);   // 답장 알림
```

**신원 확인 (운영에서 권장).** 개발 탭에서 앱마다 켜요. 게임 서버가 앱 비밀키로 유저 ID 를 서명하고, 게임은 그 값을 `userAuthToken` 으로 넘겨요.

```js
const userAuthToken = crypto.createHmac('sha256', APP_SECRET).update(userId).digest('hex');
```

- Unity SDK: [`sdk/unity/com.kdesk.sdk`](sdk/unity/com.kdesk.sdk/Documentation~/README.ko.md) — Package Manager > Add package from git URL
  `https://github.com/dannykass/kdesk.git?path=sdk/unity/com.kdesk.sdk`
- 다른 언어의 HMAC 예시, 답장 알림(FCM·APNs 키, 토큰 API), 웹훅, Unity 가 아닌 앱: [docs/INTEGRATION.ko.md](docs/INTEGRATION.ko.md)

---

## 비용

하루 문의 수백 건 규모는 **Cloudflare 무료 플랜**으로 충분해요 (Workers 요청 하루 10만 건, D1·KV·Queues·Cron 무료 범위). 많아지면 Workers Paid(월 $5)로 올리면 돼요. AI 를 켜면 Claude/OpenAI API 사용료가 따로 들어요.

첨부 파일은 기본으로 KV 에 저장해요 (카드 등록 없이 쓸 수 있게). 첨부가 많아지면 `wrangler.jsonc` 의 `r2_buckets` 주석을 풀어 R2 로 바꾸세요 — 코드는 그대로예요.

## 업데이트

Deploy 버튼으로 설치하면 내 GitHub 에 K Desk 저장소가 생기고, 그 저장소에 커밋하면 자동으로 다시 배포돼요. 새 버전은:

```bash
git remote add upstream https://github.com/dannykass/kdesk.git   # 처음 한 번
git pull upstream main
git push
```

DB 변경(마이그레이션)도 배포할 때 자동으로 적용돼요.

## 명령어로 설치하기 · 로컬 개발

[English README](README.md#install-from-the-command-line-developers) 와 같아요 (`npm install` → `npx wrangler login` → `npm run deploy`, 로컬은 `npm run dev` · `npm test`).

상담사 앱 문구는 `public/*.js|html` 에 `L('English', '한국어')` 로 두 언어가 나란히 있어요.

## 보안

- 상담사 로그인: 이메일 + 비밀번호 (PBKDF2), HttpOnly 세션 쿠키, 10번 실패 시 15분 잠금, CSRF 차단
- 첫 관리자는 설치 코드(`SETUP_CODE`)를 아는 사람만 만들 수 있어요
- 유저는 App ID + 유저 ID 로 받은 24시간 세션으로 본인 문의에만 접근해요. 신원 확인을 켜면 유저 ID 가 게임 서버 서명(앱 비밀키 HMAC-SHA256)과 맞아야 해요
- 화면에서 넣은 비밀값은 내 Cloudflare 계정의 D1 에만 저장돼요

## 라이선스

[MIT](LICENSE)

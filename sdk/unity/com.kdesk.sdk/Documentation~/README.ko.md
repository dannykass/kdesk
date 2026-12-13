# K Desk Unity SDK (v2.0.1)

[English](README.md)

게임의 "고객센터" 버튼에 K Desk 문의 화면을 붙이는 패키지예요. Android · iOS 에서 세로 전체 화면 웹뷰로 열리고, 문구·문의 흐름은 K Desk 상담사 앱에서 바꾸면 클라 패치 없이 반영돼요.

헬프쉬프트 같은 인앱 고객센터 SDK 에서 흔히 쓰는 방식을 따라요: **App ID + 유저 ID**, 필요하면 게임 서버가 서명한 신원 확인 토큰.

## 설치

Unity Package Manager › Add package from git URL:

```
https://github.com/dannykass/kdesk.git?path=sdk/unity/com.kdesk.sdk
```

## 빠른 시작

```csharp
using KDesk;

var kdesk = KDeskSdk.GetInstance();
kdesk.Install("app_xxxxxxxxxxxx", "https://your-desk.workers.dev");   // App ID: 데스크 › 설정 › 앱

// 게임 로그인 뒤 (안 하면 이 기기 기준 비로그인 유저로 문의)
kdesk.Login(new Dictionary<string, string> {
    { "userId", "12345" }, { "userName", "Alice" }, { "userEmail", "alice@example.com" },
    { "userAuthToken", 게임서버가_만든_토큰 },   // 신원 확인을 켰을 때만
});

kdesk.ShowConversation();
```

## 함수

| 함수 | 하는 일 |
|---|---|
| `Install(appId, deskUrl)` | 앱 시작 때 한 번. 서버 설정은 뒤에서 받아 와요. |
| `Login(userData)` | 유저 지정. userId 가 없으면 false. 거부되면 `userAuthenticationFailure` 이벤트. |
| `Logout()` | 비로그인으로. 문의 이력은 데스크에 남고, 이 기기의 푸시 토큰은 지워요. |
| `SetUserAttributes(dict)` | 상담사에게 보일 값 (`vip_level`, `server` 등). 처음 보는 이름은 유저 필드가 자동으로 생겨요. |
| `LeaveBreadcrumb(text)` | 문의 직전 유저 행동 기록 (최근 30개). |
| `ShowConversation(config)` | 문의 화면 열기. `Category`, `Source`, `Note`, `Tags`, `Metadata`. |
| `CloseSession()` | 문의 화면 닫기. |
| `SetLanguage("ja")` | 문의 화면 언어 (기본: 기기 언어). |
| `SetEventsListener(listener)` | `KDeskEvent` 이벤트 받기. |
| `RequestUnreadMessageCount(fromServer)` | `receivedUnreadMessageCount` { count, fromCache } 로 답이 와요. |
| `RegisterPushToken(token)` | 답장 알림용 FCM 토큰 또는 APNs 기기 토큰. |
| `HandlePush(data, opened)` | K Desk 푸시(`origin` = `kdesk`)면 true. 눌렀으면 문의 화면을 열어요. |
| `HandleDeepLink(url)` | `mygame://kdesk` 같은 링크면 문의 화면을 열어요. |

## 신원 확인 (운영에서 권장)

데스크 › 설정 › 앱에서 켜요. **게임 서버**가 앱 비밀키로 유저 ID 를 서명하고, 게임은 그 값을 `userAuthToken` 으로 넘겨요. 비밀키는 절대 게임에 넣지 마세요.

```js
const userAuthToken = crypto.createHmac('sha256', APP_SECRET).update(userId).digest('hex');
```

## 요구 사항

Unity 2021.3+, Android 5.0+ (API 21), iOS 12+.

# 게임 연동 가이드

[English](INTEGRATION.md)

K Desk 를 게임에 붙이는 방법이에요. 상담사 앱 **개발** 탭의 "연동 가이드"에는 내 주소·App ID 가 채워진 버전이 있어요.

## 동작 방식

1. **앱** — 게임 빌드마다 **App ID** 가 있어요 (개발 탭 > 앱). K Desk 하나가 여러 앱을 받을 수 있고, 앱마다 **LIVE** / **QA** 를 정해요. 같은 유저 ID 라도 LIVE·QA 는 다른 유저예요.
2. **세션** — SDK 가 `app_id` + `user_id` (비로그인이면 설치마다 임의로 만든 `device_id`)를 `POST /cs/session` 으로 보내 24시간 세션 토큰을 받아요. 나머지 요청은 모두 이 토큰을 써요.
3. **신원 확인 (선택 · 권장)** — 앱에서 필수로 켜면 세션 요청에 `user_auth_token` = `hex(HMAC-SHA256(키 = 앱 비밀키, 메시지 = user_id))` 가 있어야 해요. **게임 서버**가 만들어요. 끄면 유저 ID 만 알면 그 유저의 문의를 볼 수 있어요.

헬프쉬프트 같은 인앱 고객센터 SDK 와 같은 방식이에요.

## 1. 게임 서버: 유저 ID 서명 (신원 확인을 켤 때만)

앱 비밀키는 개발 탭 > 앱 > 보기에서 복사해요. 게임 서버에만 두세요.

```js
// Node.js
const userAuthToken = crypto.createHmac('sha256', process.env.KDESK_APP_SECRET).update(String(userId)).digest('hex');
```
```csharp
// C# (.NET)
using var h = new HMACSHA256(Encoding.UTF8.GetBytes(appSecret));
var userAuthToken = Convert.ToHexString(h.ComputeHash(Encoding.UTF8.GetBytes(userId))).ToLowerInvariant();
```
```python
# Python
user_auth_token = hmac.new(APP_SECRET.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
```
```php
$userAuthToken = hash_hmac('sha256', $userId, $appSecret);   // PHP
```

로그인 응답에 실어 게임에 주고, 게임은 `Login` 에 넘겨요. 유저 ID 는 영문·숫자·`_ @ . : -` 만 (최대 64자).

비밀키가 새면 앱 표의 **새로 만들기**를 누르고 게임 서버 키도 바꾸세요. 이전 토큰은 바로 안 돼요.

## 2. 클라: Unity SDK

[sdk/unity/com.kdesk.sdk](../sdk/unity/com.kdesk.sdk/Documentation~/README.ko.md) 를 보세요.

```csharp
var kdesk = KDeskSdk.GetInstance();
kdesk.Install("app_xxxxxxxxxxxx", "https://your-desk.workers.dev");
kdesk.Login(new Dictionary<string, string> { { "userId", "12345" }, { "userAuthToken", 게임서버_토큰 } });
kdesk.SetUserAttributes(new Dictionary<string, object> { { "vip_level", 5 }, { "server", "asia-1" } });
kdesk.ShowConversation();
```

`SetUserAttributes` (와 `ShowConversation` 의 `Metadata`) 로 보낸 값은 상담사에게 유저 필드로 보여요. 처음 보는 이름(영문 소문자·숫자·`_`)은 필드가 자동으로 생기고, 이름·연결은 개발 탭 > 앱이 보내는 값에서 바꿔요.

## 3. 클라: Unity 가 아닌 앱 (네이티브 웹뷰)

문의 화면은 `https://<K Desk 주소>/chat` 웹 페이지라 어느 앱이든 웹뷰로 열고 브리지만 붙이면 돼요. Unity SDK 의 `KDeskPlugin.java` (Android) · `KDeskPlugin.mm` (iOS) 가 예시예요.

**세션 받기**

```http
POST /cs/session
{ "app_id": "app_xxxxxxxxxxxx", "user_id": "12345", "user_name": "Alice", "user_email": "a@example.com",
  "user_auth_token": "<신원 확인 때만>", "device_id": "<설치마다 임의의 ID>" }
```

→ `200 { "token": "...", "expires_at": ..., "user_id": "12345", "anonymous": false }`
→ `401 { "error": "auth_failed", "reason": "auth_token_not_provided" | "invalid_auth_token" }` · `404 unknown_app`

`user_id` 가 없으면 `device_id`(8자 이상) 기준 비로그인 유저예요.

**앱 → 문의 화면 (시작 값)** — Android: `addJavascriptInterface(bridge, "KDeskBridge")` 의 `getInit()` · `call(action, json)` / iOS: 시작 때 `window.KDeskNativeInit = {...}` 주입 + `webkit.messageHandlers.kdesk`

```json
{ "token": "<세션 토큰>",
  "context": { "locale": "ko-KR", "platform": "android", "app_version": "1.2.3", "device_model": "Pixel 8", "os_version": "Android 15",
               "lang": "ko", "vip_level": 5, "metadata": { "order_id": "A-1" }, "breadcrumbs": ["상점 열기"], "tags": ["shop"],
               "entry_category": "payment_inquiry", "entry_source": "shop_purchase_fail" } }
```

**문의 화면 → 앱 (`call(action, payload)`)**

| action | payload | 앱이 할 일 |
|---|---|---|
| `close` | `{}` | 웹뷰 닫기 |
| `openUrl` | `{ "url": "..." }` | 게임 딥링크면 웹뷰를 닫고 게임에서 처리, `https` 면 외부 브라우저 |
| `refreshToken` | `{}` | 세션을 새로 받아(`POST /cs/session`) `window.KDesk.onNative({ type: 'token', token })` 호출 |
| `seen` | `{ "id": 123 }` | 마지막으로 본 답장 ID 저장 (배지용) |
| `event` | `{ "name": "ticket_created" \| "message_sent", ... }` | 분석 이벤트 (선택) |

**안 읽은 답장 배지**: `GET /cs/unread?last_seen=<id>` (`Authorization: Bearer <세션>`) → `{ unread, latest_agent_message_id }`

## 4. 답장 알림 — FCM · APNs 직접 발송 (권장)

| 필요한 것 | 어디서 | K Desk 어디에 |
|---|---|---|
| Firebase 서비스 계정 JSON | Firebase 콘솔 > 프로젝트 설정 > 서비스 계정 > **새 비공개 키 생성** | 개발 탭 > 비밀값 > 파일 불러오기 |
| (Firebase 없이 iOS) APNs 인증 키 `.p8` + 키 ID · 팀 ID | Apple Developer > **Keys** | 개발 탭 > 비밀값 |
| (위와 함께) iOS 번들 ID | Xcode / Unity Player Settings | 개발 탭 > 게임 연동 |

iOS 도 Firebase Messaging 을 쓰면 FCM 키 하나로 충분해요. Xcode 로 설치한 개발 빌드는 QA 서버의 **APNs 개발 빌드**를 켜요. 그다음 **답장 알림 = FCM · APNs 직접 발송** → **테스트 알림**으로 확인해요.

- 앱: `kdesk.RegisterPushToken(token)` / 직접: `POST /cs/push-token` `{ "token", "provider": "fcm" | "apns", "platform" }` (세션 토큰), 로그아웃 때 `DELETE /cs/push-token`
- 알림 데이터: `origin` = `kdesk`, `kdesk` = `reply` | `outbound` | `test`, `ticket_id`, `deep_link` → 모든 푸시를 `kdesk.HandlePush(data, opened)` 에 넘기면 K Desk 푸시만 처리해요 (아니면 false)

## 5. 답장 알림 — 웹훅 (게임 서버가 직접 보낼 때)

**답장 알림 = 웹훅** 으로 두고 주소를 넣으면 상담원이 답장할 때 POST 해요.

```json
X-KDesk-Signature: sha256=<본문을 PUSH_WEBHOOK_SECRET 으로 HMAC-SHA256 한 hex>
{ "event": "reply", "user_id": "12345", "game_env": "live", "ticket_id": 42, "lang": "ko",
  "category": "login_issue", "title": "고객센터", "body": "답변이 도착했어요.", "deep_link": "mygame://kdesk", "has_button": false, "sent_at": 1700000000 }
```

2xx 가 아니면 최대 5번 다시 보내요. CleverTap 을 쓰면 **답장 알림 = CleverTap** 으로 두고 계정 ID·Passcode 를 비밀값에 넣어요.

## 6. 먼저 보내기

티켓 목록의 **먼저 보내기**로 유저 ID 에게 메시지를 먼저 보낼 수 있어요 (최대 500명, 버튼 가능). 개발 탭 > **버튼 링크 바꾸기**를 정해 두면 이벤트 페이지 주소를 앱 딥링크로 바꿔 보내요.

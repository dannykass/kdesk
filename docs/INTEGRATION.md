# Integration guide

[한국어](INTEGRATION.ko.md)

How to connect K Desk to your game. The **Integration guide** in the agent app's **Developers** tab has a version filled in with your own URL and App IDs.

## How it works

1. **App** — each game build gets an **App ID** (Developers tab > Apps). One K Desk can serve several apps, each marked **LIVE** or **QA**. The same user ID on LIVE and QA is two different users.
2. **Session** — the SDK sends `app_id` + `user_id` (or a random per-install `device_id` for anonymous users) to `POST /cs/session` and gets a 24-hour session token. Everything else uses that token.
3. **Identity verification (optional, recommended)** — when it's required for an app, the session request must include `user_auth_token` = `hex(HMAC-SHA256(key = app secret, message = user_id))`, computed by **your server**. Without it, anyone who knows a user ID could read that user's inquiries.

This is the same model used by in-app support SDKs such as Helpshift.

## 1. Game server: sign the user ID (only with identity verification)

Get the app secret from Developers tab > Apps > Show. Keep it on your server only.

**Node.js**
```js
import crypto from 'node:crypto';
const userAuthToken = crypto.createHmac('sha256', process.env.KDESK_APP_SECRET).update(String(userId)).digest('hex');
```

**C# (.NET)**
```csharp
using var h = new HMACSHA256(Encoding.UTF8.GetBytes(appSecret));
var userAuthToken = Convert.ToHexString(h.ComputeHash(Encoding.UTF8.GetBytes(userId))).ToLowerInvariant();
```

**Python**
```python
import hmac, hashlib
user_auth_token = hmac.new(APP_SECRET.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
```

**Go**
```go
h := hmac.New(sha256.New, []byte(appSecret)); h.Write([]byte(userID)); token := hex.EncodeToString(h.Sum(nil))
```

**PHP**
```php
$userAuthToken = hash_hmac('sha256', $userId, $appSecret);
```

Return it to the game with your login response, then pass it to `Login`. User IDs may use letters, digits and `_ @ . : -` (max 64).

If you ever leak the secret, press **Regenerate** in the Apps table and update your server — old tokens stop working right away.

## 2. Client: Unity SDK

See [sdk/unity/com.kdesk.sdk](../sdk/unity/com.kdesk.sdk/Documentation~/README.md).

```csharp
var kdesk = KDeskSdk.GetInstance();
kdesk.Install("app_xxxxxxxxxxxx", "https://your-desk.workers.dev");
kdesk.Login(new Dictionary<string, string> { { "userId", "12345" }, { "userAuthToken", tokenFromServer } });
kdesk.SetUserAttributes(new Dictionary<string, object> { { "vip_level", 5 }, { "server", "asia-1" } });
kdesk.ShowConversation();
```

Values sent with `SetUserAttributes` (and `Metadata` in `ShowConversation`) appear to agents as user fields. A new name (lowercase letters, digits, `_`) becomes a field automatically; rename it or change its mapping in Developers tab > Values from the app.

## 3. Client: other apps (native WebView)

The support screen is the web page `https://<your K Desk>/chat`, so any app can open it in a WebView and implement a small bridge. The Unity SDK's `KDeskPlugin.java` (Android) and `KDeskPlugin.mm` (iOS) are working examples.

**Get a session**

```http
POST /cs/session
Content-Type: application/json

{ "app_id": "app_xxxxxxxxxxxx", "user_id": "12345", "user_name": "Alice", "user_email": "a@example.com",
  "user_auth_token": "<hex HMAC, only with identity verification>", "device_id": "<random ID per install>" }
```

→ `200 { "token": "...", "expires_at": 1700086400, "user_id": "12345", "anonymous": false }`
→ `401 { "error": "auth_failed", "reason": "auth_token_not_provided" | "invalid_auth_token" }` · `404 unknown_app`

Without `user_id`, the user is anonymous and identified by `device_id` (8+ characters).

**App → support screen (start values)**

- Android: `webView.addJavascriptInterface(bridge, "KDeskBridge")` exposing `getInit()` (JSON string) and `call(action, json)`
- iOS: inject `window.KDeskNativeInit = {...};` at document start and register the `webkit.messageHandlers.kdesk` handler

```json
{ "token": "<session token>",
  "context": { "locale": "en-US", "platform": "android", "app_version": "1.2.3", "device_model": "Pixel 8", "os_version": "Android 15",
               "lang": "en", "vip_level": 5, "metadata": { "order_id": "A-1" }, "breadcrumbs": ["opened shop"], "tags": ["shop"],
               "entry_category": "payment_inquiry", "entry_source": "shop_purchase_fail" } }
```

`locale` decides which language team gets the inquiry.

**Support screen → app (`call(action, payload)`)**

| action | payload | What the app does |
|---|---|---|
| `close` | `{}` | Close the WebView |
| `openUrl` | `{ "url": "..." }` | Game deep link: close the WebView and handle it; `https`: open an external browser |
| `refreshToken` | `{}` | Get a new session (`POST /cs/session`) and call `window.KDesk.onNative({ type: 'token', token })` |
| `seen` | `{ "id": 123 }` | Store the last seen reply ID (for the badge) |
| `event` | `{ "name": "ticket_created" \| "message_sent", ... }` | Analytics (optional) |

**Unread badge**: `GET /cs/unread?last_seen=<id from seen>` with `Authorization: Bearer <session>` → `{ unread, latest_agent_message_id }`

## 4. Reply notifications — FCM · APNs directly (recommended)

K Desk sends notifications through Firebase Cloud Messaging (FCM) and Apple Push Notification service (APNs) itself. No game-server work.

### Keys (once)

| What | Where to get it | Where in K Desk |
|---|---|---|
| Firebase service account JSON | Firebase console > Project settings > Service accounts > **Generate new private key** | Developers tab > Secrets > Firebase service account > Load file |
| (iOS without Firebase) APNs auth key `.p8` | Apple Developer > Certificates, IDs & Profiles > **Keys** > + (Apple Push Notifications service) | Developers tab > Secrets > APNs auth key > Load file |
| (with the above) Key ID · Team ID | Key ID on the same Keys screen, Team ID in Membership (10 characters each) | Developers tab > Secrets |
| (with the above) iOS bundle ID | Bundle Identifier in Xcode / Unity Player Settings | Developers tab > App integration > iOS bundle ID |

- If your iOS app also uses Firebase Messaging (with the APNs key uploaded to Firebase), the FCM key alone covers Android and iOS.
- Development builds installed from Xcode use the APNs sandbox — turn on **APNs development build** for the QA server. Leave it off for TestFlight / App Store builds.
- Formats are checked when you save.

Then set **Reply notifications = FCM · APNs directly** and save. Use **Test notification** with your test account's user ID to see the result per device.

### App: register the push token

Unity SDK: `kdesk.RegisterPushToken(token)`. Other apps:

```http
POST /cs/push-token
Authorization: Bearer <session token>
Content-Type: application/json

{ "token": "<FCM registration token or APNs device token hex>", "provider": "fcm", "platform": "android", "app_version": "1.2.3" }
```

- `provider`: `fcm` or `apns`. If omitted, 64+ hex characters → `apns`, otherwise `fcm`.
- A token is stored once (moves to the new user if the device changes hands). Up to 10 devices per user; notifications go to the latest 5.
- On sign-out: `DELETE /cs/push-token` `{ "token": "..." }`. Dead tokens are cleaned up automatically.

### Notification shape

- Title and body: Settings > Chat SDK > Reply push, per language (shown on the lock screen, so the reply itself isn't included)
- Data: `origin` = `kdesk`, `kdesk` = `reply` | `outbound` | `test`, `ticket_id`, `deep_link`
  - FCM: `notification` + `data` (all values are strings), high priority on Android
  - APNs: `aps.alert` + top-level keys `origin` · `kdesk` · `ticket_id` · `deep_link`
- Pass every push to `kdesk.HandlePush(data, opened)` — it returns false for pushes that aren't from K Desk.
- Failures are retried by the queue (up to 5 times); reasons appear in Developers tab > Failed jobs.

## 5. Reply notifications — webhook (your server sends the push)

Set **Reply notifications = Webhook** with a URL; K Desk POSTs to it whenever an agent replies.

```json
POST https://api.mygame.com/kdesk/notify
X-KDesk-Signature: sha256=<hex HMAC-SHA256 of the body with PUSH_WEBHOOK_SECRET>

{ "event": "reply", "user_id": "12345", "game_env": "live", "ticket_id": 42, "lang": "en",
  "category": "login_issue", "title": "Support", "body": "You have a new reply.",
  "deep_link": "mygame://kdesk", "has_button": false, "sent_at": 1700000000 }
```

- `event`: `reply` (agent or AI reply) or `outbound` (an agent messaged first)
- Non-2xx responses are retried (up to 5 times).
- Verifying the signature (Node):

```js
const sig = 'sha256=' + crypto.createHmac('sha256', process.env.PUSH_WEBHOOK_SECRET).update(rawBody).digest('hex');
if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(req.headers['x-kdesk-signature'] || ''))) return res.status(401).end();
```

Already using CleverTap? Set **Reply notifications = CleverTap** and add the account ID and passcode in Secrets (event or direct mode).

## 6. Send first (outbound)

**Send first** in the agent app's ticket list messages users by ID (up to 500 at once), optionally with a button. With **Rewrite button links** in the Developers tab, event-page URLs in buttons are converted to app deep links.

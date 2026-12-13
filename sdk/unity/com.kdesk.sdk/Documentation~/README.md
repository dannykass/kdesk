# K Desk Unity SDK (v2.0.1)

[한국어](README.ko.md)

Adds a K Desk support screen to your game's "Support" button. It opens as a full-screen portrait WebView on Android and iOS. Texts and inquiry flows are edited in the K Desk agent app and apply without a client update.

The API follows the common pattern used by in-app support SDKs such as Helpshift: **App ID + user ID**, with optional identity verification signed by your server.

## Install

Unity Package Manager › Add package from git URL:

```
https://github.com/dannykass/kdesk.git?path=sdk/unity/com.kdesk.sdk
```

## Quick start

```csharp
using KDesk;

var kdesk = KDeskSdk.GetInstance();
kdesk.Install("app_xxxxxxxxxxxx", "https://your-desk.workers.dev");   // App ID: desk › Settings › Apps

// After your own login (skip it and the user is anonymous, identified by this install)
kdesk.Login(new Dictionary<string, string> {
    { "userId", "12345" }, { "userName", "Alice" }, { "userEmail", "alice@example.com" },
    { "userAuthToken", tokenFromYourServer },   // only when Identity verification is on
});

kdesk.ShowConversation();
```

## API

| Call | What it does |
|---|---|
| `Install(appId, deskUrl)` | Once at app start. Loads the remote config in the background. |
| `Login(userData)` / `Login(userId, name, email, authToken)` | Sets the user. Returns false if userId is missing. A rejected login fires `userAuthenticationFailure`. |
| `Logout()` | Back to anonymous. Inquiries stay on the desk; this device's push token is removed for that user. |
| `SetUserAttributes(dict)` | Values shown to agents (`vip_level`, `server`, …). New names become user fields automatically. |
| `LeaveBreadcrumb(text)` / `ClearBreadcrumbs()` | Last 30 actions sent with an inquiry. |
| `ShowConversation(config)` | Opens support. Config: `Category`, `Source`, `Note`, `Tags`, `Metadata`. |
| `CloseSession()` | Closes the support screen. |
| `SetLanguage("ja")` | Support screen language (default: device language). |
| `SetEventsListener(listener)` | Receives `KDeskEvent` events. |
| `RequestUnreadMessageCount(fromServer)` | Answer arrives as `receivedUnreadMessageCount` { count, fromCache }. |
| `RegisterPushToken(token, provider)` | FCM token or APNs device token, for reply notifications. |
| `HandlePush(data, opened)` | Returns true for K Desk pushes (`origin` = `kdesk`). Tapped → opens support. |
| `HandleDeepLink(url)` | Opens support for links like `mygame://kdesk`. |

Events: `kdeskSessionStarted`, `kdeskSessionEnded`, `conversationStart` { ticketId, category }, `receivedUnreadMessageCount` { count, fromCache }, `userAuthenticationFailure` { reason }.

## Identity verification (recommended for production)

Turn it on in desk › Settings › Apps. Your **server** signs the user ID with the app secret, and the game passes the result as `userAuthToken`. Never put the secret in the game.

```js
// Node.js
const userAuthToken = crypto.createHmac('sha256', APP_SECRET).update(userId).digest('hex');
```
```python
# Python
user_auth_token = hmac.new(APP_SECRET.encode(), user_id.encode(), hashlib.sha256).hexdigest()
```
```csharp
// C# (.NET server)
var userAuthToken = Convert.ToHexString(new HMACSHA256(Encoding.UTF8.GetBytes(appSecret)).ComputeHash(Encoding.UTF8.GetBytes(userId))).ToLowerInvariant();
```

## Push (reply notifications)

1. Add the FCM service account / APNs key in desk › Dev › Push.
2. `kdesk.RegisterPushToken(token)` when your app gets a token.
3. Pass every push to `kdesk.HandlePush(data, opened)`.

## Requirements

Unity 2021.3+, Android 5.0+ (API 21), iOS 12+.

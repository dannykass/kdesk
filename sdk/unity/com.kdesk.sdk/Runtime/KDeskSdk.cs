// K Desk SDK v2.0.1 - entry point (v2.0.0: Helpshift-style API — Install(appId, deskUrl) · Login(userId, userAuthToken) · ShowConversation · events listener)
#pragma warning disable 0649 // fields filled by JsonUtility
//
//   var kdesk = KDeskSdk.GetInstance();
//   kdesk.Install("app_xxxxxxxx", "https://your-desk.workers.dev");
//   kdesk.Login(new Dictionary<string, string> { { "userId", "12345" }, { "userName", "Alice" }, { "userAuthToken", tokenFromYourServer } });
//   kdesk.ShowConversation();
//
// Not logged in? ShowConversation still works — the user is identified by this device (anonymous).
using System;
using System.Collections;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using KDesk.Internal;
using UnityEngine;

namespace KDesk
{
    public sealed class KDeskSdk
    {
        public const string Version = "2.0.1";

        static KDeskSdk _instance;
        /// <summary>The SDK singleton. Call Install on it once at app start.</summary>
        public static KDeskSdk GetInstance() => _instance ??= new KDeskSdk();
        internal static KDeskSdk Current => _instance;

        /// <summary>Seconds to cache the desk's remote config on the device (the server's config_ttl_sec wins)</summary>
        public static int ConfigCacheSec = 21600;

        /* ───────── state ───────── */
        string _appId, _apiBase, _chatUrl;
        bool _enabled = true;
        int _pollSec;
        Task _configTask = Task.CompletedTask;

        string _userId, _userName, _userEmail, _userAuthToken;   // null userId = anonymous (device)
        string _session; int _sessionExp;
        Task<string> _sessionTask;

        string _language;
        readonly Dictionary<string, object> _attributes = new Dictionary<string, object>();
        readonly List<string> _breadcrumbs = new List<string>();
        IKDeskEventsListener _listener;

        bool _showing;
        int _lastUnread = -1;
        Coroutine _poll;
        ScreenOrientation _prevOrientation;
        bool _prevRotP, _prevRotPU, _prevRotL, _prevRotR;

        /// <summary>Handle links tapped in the support screen yourself (return true to skip the default)</summary>
        public Func<string, bool> UrlHandler { get; set; }
        /// <summary>Open the support screen in portrait and restore the previous orientation after (default true)</summary>
        public bool AutoRotateToPortrait { get; set; } = true;
        /// <summary>Orientation to restore after closing (e.g. ScreenOrientation.AutoRotation)</summary>
        public ScreenOrientation? OrientationAfterClose { get; set; }
        /// <summary>HandleDeepLink treats a URL as ours when its host or first path segment is one of these</summary>
        public string[] DeepLinkKeys { get; set; } = { "kdesk", "support", "cs" };
        /// <summary>Only ask the server for unread replies on devices that used support within this many days (0 = always)</summary>
        public int PendingDays { get; set; } = 7;

        /// <summary>True after Install, unless the desk turned the SDK off remotely (hide your support button then)</summary>
        public bool IsAvailable => !string.IsNullOrEmpty(_appId) && _enabled;
        public bool IsShowing => _showing;
        public bool IsLoggedIn => !string.IsNullOrEmpty(_userId);

        KDeskSdk() { KDeskCallbacks.OnEvent += HandleNativeEvent; }

        /* ───────── install ───────── */

        /// <summary>
        /// Call once at app start. appId: shown in the desk under Settings › Apps. deskUrl: your K Desk address.
        /// The remote config is fetched in the background (so the chat address can change without an app update).
        /// </summary>
        public void Install(string appId, string deskUrl)
        {
            if (string.IsNullOrWhiteSpace(appId) || string.IsNullOrWhiteSpace(deskUrl)) { Debug.LogError("[KDesk] Install: appId and deskUrl are required"); return; }
            KDeskCallbacks.Ensure();
            _appId = appId.Trim();
            _apiBase = deskUrl.Trim().TrimEnd('/');
            _chatUrl = _apiBase + "/chat";
            _configTask = LoadConfigAsync();
        }

        async Task LoadConfigAsync()
        {
            try
            {
                RemoteConfig remote = null;
                var key = _apiBase + "|" + _appId;
                if (PlayerPrefs.GetString(CfgKey, "") == key && NowSec - PlayerPrefs.GetInt(CfgAtKey, 0) < PlayerPrefs.GetInt(CfgTtlKey, ConfigCacheSec))
                    try { remote = JsonUtility.FromJson<RemoteConfig>(PlayerPrefs.GetString(CfgJsonKey, "")); } catch { remote = null; }
                if (remote == null)
                {
                    remote = await KDeskHttp.GetJsonAsync<RemoteConfig>($"{_apiBase}/cs/config?app_id={Uri.EscapeDataString(_appId)}", null, CancellationToken.None);
                    PlayerPrefs.SetString(CfgKey, key); PlayerPrefs.SetInt(CfgAtKey, NowSec);
                    PlayerPrefs.SetInt(CfgTtlKey, remote.config_ttl_sec > 0 ? remote.config_ttl_sec : ConfigCacheSec);
                    PlayerPrefs.SetString(CfgJsonKey, JsonUtility.ToJson(remote)); PlayerPrefs.Save();
                }
                if (!string.IsNullOrEmpty(remote.chat_url)) _chatUrl = remote.chat_url;
                if (!string.IsNullOrEmpty(remote.api_base)) _apiBase = remote.api_base.TrimEnd('/');
                _enabled = remote.enabled;
                _pollSec = Math.Max(0, remote.unread_poll_sec);
            }
            catch (KDeskHttp.HttpError e) when (e.Status == 404)
            {
                Debug.LogError($"[KDesk] Unknown app ID '{_appId}'. Check Settings › Apps in your desk.");
                Fire(KDeskEvent.UserAuthenticationFailure, new Dictionary<string, object> { { "reason", "unknown_app" } });
            }
            catch (Exception e) { Debug.LogWarning($"[KDesk] /cs/config failed, using defaults: {e.Message}"); }
        }

        /* ───────── users ───────── */

        /// <summary>
        /// Log a user in. Keys: userId (required), userName, userEmail, userAuthToken.
        /// userAuthToken = hex HMAC-SHA256(userId, app secret) made on YOUR server — required only when
        /// "Identity verification" is on for the app. Returns false if userId is missing.
        /// A rejected login is reported with the userAuthenticationFailure event.
        /// </summary>
        public bool Login(Dictionary<string, string> userData)
        {
            if (userData == null || !userData.TryGetValue("userId", out var id) || string.IsNullOrWhiteSpace(id)) { Debug.LogError("[KDesk] Login: userId is required"); return false; }
            userData.TryGetValue("userName", out var name);
            userData.TryGetValue("userEmail", out var email);
            userData.TryGetValue("userAuthToken", out var auth);
            return Login(id, name, email, auth);
        }

        /// <summary>Typed version of Login(Dictionary)</summary>
        public bool Login(string userId, string userName = null, string userEmail = null, string userAuthToken = null)
        {
            if (string.IsNullOrWhiteSpace(userId)) return false;
            if (userId.Trim() != _userId) { _lastUnread = -1; }
            _userId = userId.Trim(); _userName = userName; _userEmail = userEmail; _userAuthToken = userAuthToken;
            _session = null; _sessionTask = null;
            if (!string.IsNullOrEmpty(_appId)) _ = AfterLoginAsync();
            return true;
        }

        async Task AfterLoginAsync()
        {
            var token = await GetSessionAsync(false);   // checks the token now so a bad userAuthToken shows up right away
            if (token != null && !string.IsNullOrEmpty(_pushToken)) await RegisterPushTokenAsync(_pushToken, _pushProvider);
        }

        /// <summary>Log out (this device only — the user's inquiries stay on the desk). Removes this device's push token for that user.</summary>
        public void Logout()
        {
            if (!string.IsNullOrEmpty(_session) && !string.IsNullOrEmpty(_pushToken)) _ = DeletePushTokenSafe(_session, _pushToken);
            PlayerPrefs.DeleteKey(PushRegKey);
            _userId = _userName = _userEmail = _userAuthToken = null;
            _session = null; _sessionTask = null; _lastUnread = -1;
            _attributes.Clear(); _breadcrumbs.Clear();
            StopPolling();
        }

        /// <summary>Values shown to agents next to every inquiry (e.g. { "vip_level", 5 }, { "server", "asia-1" }).
        /// Use lowercase names with letters, digits and _. A new name becomes a user field on the desk automatically. null removes a value.</summary>
        public void SetUserAttributes(Dictionary<string, object> attributes)
        {
            if (attributes == null) return;
            foreach (var kv in attributes)
            {
                if (string.IsNullOrEmpty(kv.Key)) continue;
                if (kv.Value == null) _attributes.Remove(kv.Key); else _attributes[kv.Key] = kv.Value;
            }
        }

        /// <summary>Record what the user did before contacting support (last 30 are sent with the inquiry)</summary>
        public void LeaveBreadcrumb(string breadcrumb)
        {
            if (string.IsNullOrWhiteSpace(breadcrumb)) return;
            _breadcrumbs.Add($"{DateTime.UtcNow:HH:mm:ss} {breadcrumb.Trim()}");
            if (_breadcrumbs.Count > 30) _breadcrumbs.RemoveAt(0);
        }

        public void ClearBreadcrumbs() => _breadcrumbs.Clear();

        /// <summary>Support screen language (en, ja, ko, zh-hant, …). Default: device language.</summary>
        public void SetLanguage(string language) => _language = language;

        public void SetEventsListener(IKDeskEventsListener listener) => _listener = listener;

        /* ───────── support screen ───────── */

        /// <summary>Open the support screen (full-screen native WebView)</summary>
        public void ShowConversation(KDeskConversationConfig config = null) => _ = ShowConversationAsync(config);

        /// <summary>Dictionary version. Keys: category, source, note, tags (List&lt;string&gt;), metadata (Dictionary&lt;string, object&gt;)</summary>
        public void ShowConversation(Dictionary<string, object> config)
        {
            var c = new KDeskConversationConfig();
            if (config != null)
            {
                if (config.TryGetValue("category", out var v)) c.Category = v as string;
                if (config.TryGetValue("source", out v)) c.Source = v as string;
                if (config.TryGetValue("note", out v)) c.Note = v as string;
                if (config.TryGetValue("tags", out v) && v is IEnumerable<string> t) c.Tags = new List<string>(t);
                if (config.TryGetValue("metadata", out v) && v is Dictionary<string, object> m) c.Metadata = m;
            }
            ShowConversation(c);
        }

        public async Task<KDeskResult> ShowConversationAsync(KDeskConversationConfig config = null)
        {
            if (_showing) return KDeskResult.Ok();
            if (string.IsNullOrEmpty(_appId)) return KDeskResult.Fail("call Install first");
            await _configTask;
            if (!_enabled) { Debug.LogWarning("[KDesk] The desk has turned the SDK off (IsAvailable=false)"); return KDeskResult.Fail("disabled"); }
            var token = await GetSessionAsync(false);
            if (token == null) return KDeskResult.Fail("session failed");
            var init = new Dictionary<string, object>
            {
                { "version", 3 }, { "token", token }, { "platform", PlatformName }, { "context", BuildContext(config) },
            };
            _showing = true;
            await EnterPortraitAsync();
            KDeskNative.Bridge.Open(_chatUrl, MiniJson.Serialize(init), KDeskCallbacks.ObjectName);
            Fire(KDeskEvent.SessionStarted, null);
            if (Application.isEditor) { _showing = false; RestoreOrientation(); }   // the editor opens a browser and returns
            return KDeskResult.Ok();
        }

        /// <summary>Close the support screen</summary>
        public void CloseSession() { if (_showing) KDeskNative.Bridge.Close(); }

        /// <summary>If the URL is a support link (e.g. mygame://kdesk), opens the support screen and returns true</summary>
        public bool HandleDeepLink(string url)
        {
            if (!IsOurDeepLink(url)) return false;
            MarkPending();
            ShowConversation(new KDeskConversationConfig { Source = "push" });
            return true;
        }

        bool IsOurDeepLink(string url)
        {
            if (string.IsNullOrEmpty(url)) return false;
            try
            {
                var u = new Uri(url);
                var host = (u.Host ?? "").ToLowerInvariant();
                var first = u.AbsolutePath.Trim('/').Split('/')[0].ToLowerInvariant();
                foreach (var k in DeepLinkKeys) if (host == k || first == k) return true;
            }
            catch (UriFormatException) { }
            return false;
        }

        /* ───────── unread replies ───────── */

        /// <summary>
        /// Ask for the number of unread agent replies. The answer arrives as the receivedUnreadMessageCount event.
        /// fromServer=false returns the cached count. Devices with no recent support use (PendingDays) are not asked
        /// — a reply push (HandlePush) marks them again.
        /// </summary>
        public void RequestUnreadMessageCount(bool fromServer)
        {
            StartPolling();
            if (!fromServer || !HasPending || _showing || !IsAvailable)
            {
                Fire(KDeskEvent.ReceivedUnreadMessageCount, new Dictionary<string, object> { { "count", Math.Max(0, _lastUnread) }, { "fromCache", true } });
                return;
            }
            _ = FetchUnreadSafe();
        }

        float _lastFetchAt = -9999f;

        async Task FetchUnreadAsync()
        {
            _lastFetchAt = Time.realtimeSinceStartup;
            var token = await GetSessionAsync(true);
            if (token == null) return;
            var url = $"{_apiBase}/cs/unread?last_seen={LastSeen}";
            UnreadResponse r;
            try { r = await KDeskHttp.GetJsonAsync<UnreadResponse>(url, token, CancellationToken.None); }
            catch (KDeskHttp.HttpError e) when (e.Status == 401)
            {
                _session = null;   // expired → new session, try once more
                token = await GetSessionAsync(true);
                if (token == null) return;
                r = await KDeskHttp.GetJsonAsync<UnreadResponse>(url, token, CancellationToken.None);
            }
            _lastUnread = r?.unread ?? 0;
            Fire(KDeskEvent.ReceivedUnreadMessageCount, new Dictionary<string, object> { { "count", _lastUnread }, { "fromCache", false } });
        }

        async Task FetchUnreadSafe()
        {
            try { await FetchUnreadAsync(); }
            catch (Exception e) { Debug.Log($"[KDesk] unread check failed: {e.Message}"); }
        }

        void StartPolling()
        {
            if (_poll != null || _pollSec <= 0) return;
            _poll = KDeskCallbacks.Instance.StartCoroutine(PollLoop());
        }

        void StopPolling()
        {
            if (_poll == null) return;
            KDeskCallbacks.Instance.StopCoroutine(_poll);
            _poll = null;
        }

        IEnumerator PollLoop()
        {
            var wait = new WaitForSecondsRealtime(Mathf.Max(15, _pollSec));
            while (true)
            {
                yield return wait;
                if (!_showing && HasPending && IsAvailable) _ = FetchUnreadSafe();
            }
        }

        internal void OnAppResumed()
        {
            if (!_showing && HasPending && IsAvailable && _listener != null && Time.realtimeSinceStartup - _lastFetchAt > 30) _ = FetchUnreadSafe();
        }

        /* ───────── push ───────── */

        string _pushToken;
        KDeskPushProvider _pushProvider = KDeskPushProvider.Auto;

        /// <summary>
        /// Register this device's push token so agent replies arrive as notifications (the desk sends FCM / APNs directly).
        /// Firebase: pass e.Token from FirebaseMessaging.TokenReceived. iOS without Firebase: the APNs device token (hex).
        /// Safe to call before Login — it is sent again after login. Same user + token is not re-sent for 7 days.
        /// </summary>
        public void RegisterPushToken(string token, KDeskPushProvider provider = KDeskPushProvider.Auto) => _ = RegisterPushTokenAsync(token, provider);

        public async Task<KDeskResult> RegisterPushTokenAsync(string token, KDeskPushProvider provider = KDeskPushProvider.Auto)
        {
            if (string.IsNullOrEmpty(token)) return KDeskResult.Fail("empty token");
            _pushToken = token.Trim(); _pushProvider = provider;
            if (string.IsNullOrEmpty(_appId)) return KDeskResult.Fail("call Install first");
            var regKey = $"{_appId}|{_userId ?? "~" + DeviceId}|{_pushToken}";
            var saved = PlayerPrefs.GetString(PushRegKey, "");
            var sep = saved.LastIndexOf('#');
            if (sep > 0 && saved.Substring(0, sep) == regKey && int.TryParse(saved.Substring(sep + 1), out var at) && NowSec - at < 7 * 86400) return KDeskResult.Ok();
            var session = await GetSessionAsync(true);
            if (session == null) return KDeskResult.Fail("session failed");
            var body = MiniJson.Serialize(new Dictionary<string, object> {
                { "token", _pushToken }, { "provider", provider == KDeskPushProvider.Apns ? "apns" : provider == KDeskPushProvider.Fcm ? "fcm" : "" },
                { "platform", PlatformName }, { "app_version", Application.version } });
            try { await KDeskHttp.SendJsonAsync("POST", $"{_apiBase}/cs/push-token", body, session, CancellationToken.None); }
            catch (Exception e) { return KDeskResult.Fail(e.Message); }
            PlayerPrefs.SetString(PushRegKey, $"{regKey}#{NowSec}"); PlayerPrefs.Save();
            return KDeskResult.Ok();
        }

        async Task DeletePushTokenSafe(string session, string token)
        {
            try { await KDeskHttp.SendJsonAsync("DELETE", $"{_apiBase}/cs/push-token", MiniJson.Serialize(new Dictionary<string, object> { { "token", token } }), session, CancellationToken.None); }
            catch (Exception e) { Debug.LogWarning($"[KDesk] push token delete failed: {e.Message}"); }
        }

        /// <summary>
        /// Pass every received push here. Returns true when it is a K Desk reply (data "origin" = "kdesk"):
        /// opened=false refreshes the unread count, opened=true (user tapped it) opens the support screen.
        /// Returns false for other pushes — handle them as usual.
        /// </summary>
        public bool HandlePush(IDictionary<string, object> pushData, bool opened = false)
            => pushData != null && HandlePush(MiniJson.Serialize(pushData), opened);

        public bool HandlePush(IDictionary<string, string> pushData, bool opened = false)
        {
            if (pushData == null) return false;
            var d = new Dictionary<string, object>();
            foreach (var kv in pushData) d[kv.Key] = kv.Value;
            return HandlePush(d, opened);
        }

        public bool HandlePush(string pushJson, bool opened = false)
        {
            if (string.IsNullOrEmpty(pushJson)) return false;
            var text = pushJson.Replace("\\/", "/");
            var ours = Regex.IsMatch(text, "\"origin\"\\s*:\\s*\"kdesk\"") || text.Contains("\"kdesk\"");
            if (!ours)
                foreach (Match mt in Regex.Matches(text, @"[A-Za-z][A-Za-z0-9+.\-]*://[^""\s,}]+"))
                    if (IsOurDeepLink(mt.Value)) { ours = true; break; }
            if (!ours) return false;
            MarkPending();
            if (opened) ShowConversation(new KDeskConversationConfig { Source = "push" });
            else if (!_showing) _ = FetchUnreadSafe();
            return true;
        }

        /* ───────── session (internal) ───────── */

        // A 24h desk session made from appId + user (or this device). Shared by concurrent callers.
        Task<string> GetSessionAsync(bool quiet)
        {
            if (!string.IsNullOrEmpty(_session) && NowSec < _sessionExp - 300) return Task.FromResult(_session);
            return _sessionTask ??= FetchSessionAsync(quiet);
        }

        async Task<string> FetchSessionAsync(bool quiet)
        {
            var forUser = _userId;
            try
            {
                var body = new Dictionary<string, object> { { "app_id", _appId }, { "device_id", DeviceId } };
                if (!string.IsNullOrEmpty(_userId))
                {
                    body["user_id"] = _userId;
                    if (!string.IsNullOrEmpty(_userName)) body["user_name"] = _userName;
                    if (!string.IsNullOrEmpty(_userEmail)) body["user_email"] = _userEmail;
                    if (!string.IsNullOrEmpty(_userAuthToken)) body["user_auth_token"] = _userAuthToken;
                }
                var r = await KDeskHttp.PostJsonAsync<SessionResponse>($"{_apiBase}/cs/session", MiniJson.Serialize(body), null, CancellationToken.None);
                if (forUser != _userId) return null;   // user changed while waiting
                _session = r.token; _sessionExp = r.expires_at > 0 ? r.expires_at : NowSec + 3600;
                return _session;
            }
            catch (KDeskHttp.HttpError e) when (e.Status == 401 || e.Status == 404)
            {
                var reason = e.Status == 404 ? "unknown_app" : (ErrorReason(e.Body) ?? "invalid_auth_token");
                Debug.LogWarning($"[KDesk] login rejected: {reason}");
                Fire(KDeskEvent.UserAuthenticationFailure, new Dictionary<string, object> { { "reason", reason } });
                return null;
            }
            catch (Exception e)
            {
                if (!quiet) Debug.LogWarning($"[KDesk] session failed: {e.Message}");
                return null;
            }
            finally { _sessionTask = null; }
        }

        static string ErrorReason(string body)
        {
            try { var r = JsonUtility.FromJson<ErrorResponse>(body ?? ""); return string.IsNullOrEmpty(r?.reason) ? null : r.reason; } catch { return null; }
        }

        /* ───────── native events ───────── */

        void HandleNativeEvent(NativeEvent ev)
        {
            switch (ev.type)
            {
                case "closed":
                    if (!_showing) return;
                    _showing = false;
                    RestoreOrientation();
                    Fire(KDeskEvent.SessionEnded, null);
                    MarkPending();
                    _ = FetchUnreadSafe();
                    break;
                case "seen":
                    if (int.TryParse(ev.id, out var id) && id > LastSeen) LastSeen = id;
                    if (_lastUnread != 0) { _lastUnread = 0; Fire(KDeskEvent.ReceivedUnreadMessageCount, new Dictionary<string, object> { { "count", 0 }, { "fromCache", false } }); }
                    break;
                case "refreshToken":
                    _ = RefreshTokenForWebViewAsync();
                    break;
                case "openUrl":
                    OpenUrl(ev.url);
                    break;
                case "event":
                    if (ev.name == "ticket_created")
                    {
                        MarkPending();
                        Fire(KDeskEvent.ConversationStart, new Dictionary<string, object> { { "ticketId", ev.ticket_id ?? "" }, { "category", ev.category ?? "" } });
                    }
                    break;
                case "error":
                    Debug.LogWarning($"[KDesk] native error: {ev.message}");
                    break;
            }
        }

        async Task RefreshTokenForWebViewAsync()
        {
            _session = null;
            var token = await GetSessionAsync(false);
            KDeskNative.Bridge.SetToken(token ?? "");
        }

        void OpenUrl(string url)
        {
            if (string.IsNullOrEmpty(url)) return;
            if (UrlHandler != null && UrlHandler(url)) return;
            var isWeb = url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || url.StartsWith("https://", StringComparison.OrdinalIgnoreCase);
            if (!isWeb) CloseSession();   // game deep links (shop, rewards) close the support screen first
            Application.OpenURL(url);
        }

        void Fire(string name, Dictionary<string, object> data)
        {
            if (_listener == null) return;
            try { _listener.HandleKDeskEvent(name, data ?? new Dictionary<string, object>()); }
            catch (Exception e) { Debug.LogException(e); }
        }

        /* ───────── orientation ───────── */

        async Task EnterPortraitAsync()
        {
            if (!AutoRotateToPortrait || Application.isEditor) return;
            _prevOrientation = Screen.orientation;
            _prevRotP = Screen.autorotateToPortrait; _prevRotPU = Screen.autorotateToPortraitUpsideDown;
            _prevRotL = Screen.autorotateToLandscapeLeft; _prevRotR = Screen.autorotateToLandscapeRight;
            if (Screen.width < Screen.height && _prevOrientation == ScreenOrientation.Portrait) return;
            Screen.orientation = ScreenOrientation.Portrait;
            var until = Time.realtimeSinceStartup + 0.6f;   // wait for the rotation (opening mid-rotation can break the layout)
            while (Screen.width > Screen.height && Time.realtimeSinceStartup < until) await Task.Yield();
        }

        void RestoreOrientation()
        {
            if (!AutoRotateToPortrait || Application.isEditor) return;
            Screen.autorotateToPortrait = _prevRotP; Screen.autorotateToPortraitUpsideDown = _prevRotPU;
            Screen.autorotateToLandscapeLeft = _prevRotL; Screen.autorotateToLandscapeRight = _prevRotR;
            Screen.orientation = OrientationAfterClose ?? _prevOrientation;
        }

        /* ───────── helpers ───────── */

        Dictionary<string, object> BuildContext(KDeskConversationConfig o)
        {
            var c = new Dictionary<string, object>
            {
                { "platform", PlatformName },
                { "app_version", Application.version },
                { "device_model", SystemInfo.deviceModel },
                { "os_version", SystemInfo.operatingSystem },
                { "sdk_version", "unity-" + Version },
            };
            if (!string.IsNullOrEmpty(_language)) c["lang"] = _language;   // the native side adds the device locale
            foreach (var kv in _attributes) c[kv.Key] = kv.Value;
            if (_breadcrumbs.Count > 0) c["breadcrumbs"] = new List<string>(_breadcrumbs);
            if (o != null)
            {
                if (!string.IsNullOrEmpty(o.Source)) c["entry_source"] = o.Source;
                if (!string.IsNullOrEmpty(o.Category)) c["entry_category"] = o.Category;
                if (!string.IsNullOrEmpty(o.Note)) c["entry_note"] = o.Note;
                if (o.Tags != null && o.Tags.Count > 0) c["tags"] = new List<string>(o.Tags);
                if (o.Metadata != null && o.Metadata.Count > 0) c["metadata"] = new Dictionary<string, object>(o.Metadata);
            }
            return c;
        }

        static string PlatformName => Application.platform == RuntimePlatform.IPhonePlayer ? "ios" : Application.platform == RuntimePlatform.Android ? "android" : "editor";
        static int NowSec => (int)DateTimeOffset.UtcNow.ToUnixTimeSeconds();

        // A random ID for this install (not the hardware ID) — identifies anonymous users
        static string DeviceId
        {
            get
            {
                var id = PlayerPrefs.GetString(DeviceKey, "");
                if (string.IsNullOrEmpty(id)) { id = Guid.NewGuid().ToString("N"); PlayerPrefs.SetString(DeviceKey, id); PlayerPrefs.Save(); }
                return id;
            }
        }

        const string PendingKey = "kdesk.pendingAt";
        bool HasPending
        {
            get
            {
                if (PendingDays <= 0) return true;
                var t = PlayerPrefs.GetInt(PendingKey, 0);
                return t > 0 && NowSec - t < PendingDays * 86400;
            }
        }
        void MarkPending() { PlayerPrefs.SetInt(PendingKey, NowSec); PlayerPrefs.Save(); }

        string LastSeenKey => "kdesk.lastSeen." + (_userId ?? "~device");
        int LastSeen
        {
            get => PlayerPrefs.GetInt(LastSeenKey, 0);
            set { PlayerPrefs.SetInt(LastSeenKey, value); PlayerPrefs.Save(); }
        }

        const string DeviceKey = "kdesk.deviceId", PushRegKey = "kdesk.pushReg";
        const string CfgKey = "kdesk.cfg.key", CfgAtKey = "kdesk.cfg.at", CfgTtlKey = "kdesk.cfg.ttl", CfgJsonKey = "kdesk.cfg.json";

        [Serializable] class RemoteConfig { public bool enabled = true; public string chat_url; public string api_base; public int unread_poll_sec = -1; public int bridge_version; public int config_ttl_sec = -1; }
        [Serializable] class SessionResponse { public string token; public int expires_at; public string user_id; public bool anonymous; }
        [Serializable] class ErrorResponse { public string error; public string reason; }
        [Serializable] class UnreadResponse { public int unread; public int latest_agent_message_id; }
    }
}

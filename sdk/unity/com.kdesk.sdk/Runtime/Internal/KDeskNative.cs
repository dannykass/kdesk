// K Desk SDK v1.0.0 - 플랫폼별 네이티브 연결 (Android: KDeskPlugin.java / iOS: KDeskPlugin.mm / 에디터: 브라우저)
using System.Runtime.InteropServices;
using UnityEngine;

namespace KDesk.Internal
{
    internal interface INativeBridge
    {
        /// <param name="chatUrl">문의 화면 주소</param>
        /// <param name="initJson">{ version, token, context, platform } — 웹뷰에 window 객체로 전달</param>
        /// <param name="callbackObject">UnitySendMessage 받을 게임오브젝트 이름</param>
        void Open(string chatUrl, string initJson, string callbackObject);
        void SetToken(string token);
        void Close();
        bool IsOpen { get; }
    }

    internal static class KDeskNative
    {
        static INativeBridge _bridge;

        public static INativeBridge Bridge
        {
            get
            {
                if (_bridge != null) return _bridge;
#if UNITY_ANDROID && !UNITY_EDITOR
                _bridge = new AndroidBridge();
#elif UNITY_IOS && !UNITY_EDITOR
                _bridge = new IosBridge();
#else
                _bridge = new EditorBridge();
#endif
                return _bridge;
            }
        }
    }

#if UNITY_ANDROID && !UNITY_EDITOR
    internal sealed class AndroidBridge : INativeBridge
    {
        const string PluginClass = "com.kdesk.sdk.KDeskPlugin";

        static AndroidJavaObject Activity
        {
            get
            {
                using (var unityPlayer = new AndroidJavaClass("com.unity3d.player.UnityPlayer"))
                    return unityPlayer.GetStatic<AndroidJavaObject>("currentActivity");
            }
        }

        public void Open(string chatUrl, string initJson, string callbackObject)
        {
            using (var plugin = new AndroidJavaClass(PluginClass))
            using (var activity = Activity)
                plugin.CallStatic("open", activity, chatUrl, initJson, callbackObject);
        }

        public void SetToken(string token)
        {
            using (var plugin = new AndroidJavaClass(PluginClass)) plugin.CallStatic("setToken", token ?? "");
        }

        public void Close()
        {
            using (var plugin = new AndroidJavaClass(PluginClass)) plugin.CallStatic("close");
        }

        public bool IsOpen
        {
            get { using (var plugin = new AndroidJavaClass(PluginClass)) return plugin.CallStatic<bool>("isOpen"); }
        }
    }
#endif

#if UNITY_IOS && !UNITY_EDITOR
    internal sealed class IosBridge : INativeBridge
    {
        [DllImport("__Internal")] static extern void KDesk_Open(string chatUrl, string initJson, string callbackObject);
        [DllImport("__Internal")] static extern void KDesk_SetToken(string token);
        [DllImport("__Internal")] static extern void KDesk_Close();
        [DllImport("__Internal")] static extern bool KDesk_IsOpen();

        public void Open(string chatUrl, string initJson, string callbackObject) => KDesk_Open(chatUrl, initJson, callbackObject);
        public void SetToken(string token) => KDesk_SetToken(token ?? "");
        public void Close() => KDesk_Close();
        public bool IsOpen => KDesk_IsOpen();
    }
#endif

    /// <summary>에디터·PC: 웹뷰가 없어서 브라우저로 문의 화면을 엶 (서버가 dev/로컬이면 ?dev=1 테스트 로그인)</summary>
    internal sealed class EditorBridge : INativeBridge
    {
        public bool IsOpen => false;

        public void Open(string chatUrl, string initJson, string callbackObject)
        {
            var url = chatUrl + (chatUrl.Contains("?") ? "&" : "?") + "dev=1";
            Debug.Log($"[KDesk] 에디터에서는 브라우저로 엽니다: {url}\n(앱에 넘길 값: {initJson})");
            Application.OpenURL(url);
        }

        public void SetToken(string token) { }
        public void Close() { }
    }
}

// K Desk SDK v2.0.0 - 네이티브 → Unity 이벤트 수신 (UnitySendMessage 대상 게임오브젝트, 씬이 바뀌어도 유지)
#pragma warning disable 0649 // JsonUtility 가 채우는 필드
using System;
using UnityEngine;

namespace KDesk.Internal
{
    [Serializable]
    internal class NativeEvent
    {
        public string type;      // closed | seen | refreshToken | openUrl | event | error
        public string id;        // seen: 마지막으로 본 상담사 답장 ID
        public string url;       // openUrl
        public string name;      // event: ticket_created | message_sent
        public string ticket_id; // event
        public string category;  // event
        public string message;   // error
    }

    [AddComponentMenu("")]
    internal sealed class KDeskCallbacks : MonoBehaviour
    {
        public const string ObjectName = "KDeskCallbacks";
        static KDeskCallbacks _instance;
        public static event Action<NativeEvent> OnEvent;

        public static KDeskCallbacks Ensure()
        {
            if (_instance != null) return _instance;
            var go = new GameObject(ObjectName);
            DontDestroyOnLoad(go);
            _instance = go.AddComponent<KDeskCallbacks>();
            return _instance;
        }

        public static KDeskCallbacks Instance => Ensure();

        // 네이티브가 UnitySendMessage(ObjectName, "OnNativeEvent", json) 으로 호출
        public void OnNativeEvent(string json)
        {
            NativeEvent ev;
            try { ev = JsonUtility.FromJson<NativeEvent>(json); }
            catch (Exception e) { Debug.LogWarning($"[KDesk] 이벤트 해석 실패: {json} ({e.Message})"); return; }
            if (ev == null || string.IsNullOrEmpty(ev.type)) return;
            try { OnEvent?.Invoke(ev); }
            catch (Exception e) { Debug.LogException(e); }
        }

        void OnApplicationPause(bool paused)
        {
            if (!paused) KDeskSdk.Current?.OnAppResumed();
        }
    }
}

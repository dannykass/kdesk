// K Desk SDK sample v2.0.0 - install → login → support button with unread badge → push
using System.Collections.Generic;
using KDesk;
using UnityEngine;
using UnityEngine.UI;

public class KDeskSample : MonoBehaviour, IKDeskEventsListener
{
    [SerializeField] string appId = "app_xxxxxxxxxxxx";                     // desk › Settings › Apps
    [SerializeField] string deskUrl = "https://kdesk.example.workers.dev";  // your K Desk address
    [SerializeField] Text badge;

    KDeskSdk kdesk;

    void Start()
    {
        kdesk = KDeskSdk.GetInstance();
        kdesk.Install(appId, deskUrl);
        kdesk.SetEventsListener(this);

        // After your own login. userAuthToken comes from YOUR server (see README) — only needed when Identity verification is on.
        kdesk.Login(new Dictionary<string, string> {
            { "userId", "12345" }, { "userName", "Alice" }, { "userEmail", "alice@example.com" },
            // { "userAuthToken", tokenFromYourServer },
        });
        kdesk.SetUserAttributes(new Dictionary<string, object> { { "vip_level", 5 }, { "server", "asia-1" } });
        kdesk.LeaveBreadcrumb("opened lobby");
        kdesk.RequestUnreadMessageCount(true);

        // Firebase Messaging (optional): register the token and pass pushes to K Desk
        // Firebase.Messaging.FirebaseMessaging.TokenReceived += (_, e) => kdesk.RegisterPushToken(e.Token);
        // Firebase.Messaging.FirebaseMessaging.MessageReceived += (_, e) => kdesk.HandlePush(e.Message.Data, e.Message.NotificationOpened);
    }

    // Hook this to your "Support" button
    public void OnSupportButton() => kdesk.ShowConversation();

    // e.g. from a failed purchase screen
    public void OnPurchaseFailed(string orderId) => kdesk.ShowConversation(new KDeskConversationConfig
    {
        Category = "payment_inquiry", Source = "shop_purchase_fail", Note = "order " + orderId,
        Tags = new List<string> { "purchase_fail" },
    });

    public void HandleKDeskEvent(string eventName, Dictionary<string, object> data)
    {
        switch (eventName)
        {
            case KDeskEvent.ReceivedUnreadMessageCount:
                var n = (int)data["count"];
                if (badge) { badge.gameObject.SetActive(n > 0); badge.text = n.ToString(); }
                break;
            case KDeskEvent.UserAuthenticationFailure:
                Debug.LogWarning("K Desk login rejected: " + data["reason"]);
                break;
            case KDeskEvent.SessionStarted: AudioListener.pause = true; break;
            case KDeskEvent.SessionEnded: AudioListener.pause = false; break;
        }
    }
}

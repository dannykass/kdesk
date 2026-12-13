// K Desk SDK v2.0.0 - public types: events, listener, conversation config, push provider
using System.Collections.Generic;

namespace KDesk
{
    /// <summary>Receives SDK events. Register with KDeskSdk.GetInstance().SetEventsListener(listener).</summary>
    public interface IKDeskEventsListener
    {
        /// <param name="eventName">One of the KDeskEvent constants</param>
        /// <param name="eventData">Event-specific data (may be empty, never null)</param>
        void HandleKDeskEvent(string eventName, Dictionary<string, object> eventData);
    }

    /// <summary>Event names passed to IKDeskEventsListener.HandleKDeskEvent</summary>
    public static class KDeskEvent
    {
        /// <summary>The support screen was opened.</summary>
        public const string SessionStarted = "kdeskSessionStarted";
        /// <summary>The support screen was closed.</summary>
        public const string SessionEnded = "kdeskSessionEnded";
        /// <summary>The user submitted a new inquiry. Data: ticketId, category.</summary>
        public const string ConversationStart = "conversationStart";
        /// <summary>Unread agent replies. Data: count (int), fromCache (bool).</summary>
        public const string ReceivedUnreadMessageCount = "receivedUnreadMessageCount";
        /// <summary>Login was rejected by the desk. Data: reason = auth_token_not_provided | invalid_auth_token | unknown_app.</summary>
        public const string UserAuthenticationFailure = "userAuthenticationFailure";
    }

    /// <summary>Options for ShowConversation</summary>
    public class KDeskConversationConfig
    {
        /// <summary>Open directly on this inquiry category (e.g. "payment_inquiry")</summary>
        public string Category;
        /// <summary>Where the screen was opened from (e.g. "shop_purchase_fail") — shown to agents</summary>
        public string Source;
        /// <summary>A note sent to agents with the inquiry (e.g. an order number)</summary>
        public string Note;
        /// <summary>Tags added to the inquiry</summary>
        public List<string> Tags;
        /// <summary>Extra values for this inquiry only. Same rules as SetUserAttributes.</summary>
        public Dictionary<string, object> Metadata;
    }

    /// <summary>Push token type. Auto = APNs if the token is a 64-char hex device token, otherwise FCM.</summary>
    public enum KDeskPushProvider { Auto, Fcm, Apns }

    /// <summary>Result of async calls</summary>
    public class KDeskResult
    {
        public bool IsSuccess { get; internal set; }
        public string ErrorMessage { get; internal set; }
        internal static KDeskResult Ok() => new KDeskResult { IsSuccess = true };
        internal static KDeskResult Fail(string error) => new KDeskResult { IsSuccess = false, ErrorMessage = error };
    }
}

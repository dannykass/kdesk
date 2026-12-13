// K Desk SDK v2.0.0 - HTTP (UnityWebRequest as Task) (v2.0.0: PostJsonAsync<T> for sessions, error body)
using System;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.Networking;

namespace KDesk.Internal
{
    internal static class KDeskHttp
    {
        public class HttpError : Exception
        {
            public long Status { get; }
            public string Body { get; }
            public HttpError(long status, string message, string body = null) : base(message) { Status = status; Body = body; }
        }

        public static async Task<T> GetJsonAsync<T>(string url, string bearer, CancellationToken ct)
        {
            using (var req = UnityWebRequest.Get(url))
            {
                req.timeout = 15;
                if (!string.IsNullOrEmpty(bearer)) req.SetRequestHeader("Authorization", "Bearer " + bearer);
                req.SetRequestHeader("Accept", "application/json");
                var tcs = new TaskCompletionSource<bool>();
                using (ct.Register(() => { req.Abort(); tcs.TrySetCanceled(); }))
                {
                    var op = req.SendWebRequest();
                    op.completed += _ => tcs.TrySetResult(true);
                    await tcs.Task;
                }
                if (req.result != UnityWebRequest.Result.Success)
                    throw new HttpError(req.responseCode, $"{req.responseCode} {req.error}", req.downloadHandler?.text);
                return JsonUtility.FromJson<T>(req.downloadHandler.text);
            }
        }

        /// <summary>Send a JSON body with POST / DELETE etc. (response body ignored)</summary>
        public static async Task SendJsonAsync(string method, string url, string json, string bearer, CancellationToken ct)
        {
            using (var req = new UnityWebRequest(url, method))
            {
                req.timeout = 15;
                req.uploadHandler = new UploadHandlerRaw(System.Text.Encoding.UTF8.GetBytes(json ?? "{}"));
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("Content-Type", "application/json");
                if (!string.IsNullOrEmpty(bearer)) req.SetRequestHeader("Authorization", "Bearer " + bearer);
                var tcs = new TaskCompletionSource<bool>();
                using (ct.Register(() => { req.Abort(); tcs.TrySetCanceled(); }))
                {
                    var op = req.SendWebRequest();
                    op.completed += _ => tcs.TrySetResult(true);
                    await tcs.Task;
                }
                if (req.result != UnityWebRequest.Result.Success)
                    throw new HttpError(req.responseCode, $"{req.responseCode} {req.error}", req.downloadHandler?.text);
            }
        }

        /// <summary>POST a JSON body and parse the JSON response</summary>
        public static async Task<T> PostJsonAsync<T>(string url, string json, string bearer, CancellationToken ct)
        {
            using (var req = new UnityWebRequest(url, "POST"))
            {
                req.timeout = 15;
                req.uploadHandler = new UploadHandlerRaw(System.Text.Encoding.UTF8.GetBytes(json ?? "{}"));
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("Content-Type", "application/json");
                if (!string.IsNullOrEmpty(bearer)) req.SetRequestHeader("Authorization", "Bearer " + bearer);
                var tcs = new TaskCompletionSource<bool>();
                using (ct.Register(() => { req.Abort(); tcs.TrySetCanceled(); }))
                {
                    var op = req.SendWebRequest();
                    op.completed += _ => tcs.TrySetResult(true);
                    await tcs.Task;
                }
                if (req.result != UnityWebRequest.Result.Success)
                    throw new HttpError(req.responseCode, $"{req.responseCode} {req.error}", req.downloadHandler?.text);
                return JsonUtility.FromJson<T>(req.downloadHandler.text);
            }
        }
    }
}

// K Desk SDK v1.0.0 - Android 네이티브: Unity 화면 위에 전체 화면 WebView(Dialog)로 문의 화면을 띄움
// - 별도 Activity·매니페스트 등록이 필요 없음 (Unity 패키지에 .java 로 들어가 빌드 때 함께 컴파일)
// - 웹 ↔ 앱 브리지 v2: window.KDeskBridge.getInit() / call(action, json) · 앱 → 웹: window.KDesk.onNative({...})
// - 사진 첨부(파일 선택), 뒤로 가기, 키보드·상태바 여백(Android 15 edge-to-edge 포함) 처리
package com.kdesk.sdk;

import android.app.Activity;
import android.app.Dialog;
import android.app.Fragment;
import android.app.FragmentManager;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.KeyEvent;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import com.unity3d.player.UnityPlayer;

import org.json.JSONObject;

import java.util.Iterator;
import java.util.Locale;

public final class KDeskPlugin {
    private static final String TAG = "KDesk";
    private static final String PICKER_TAG = "kdesk_picker";

    private static Dialog dialog;
    private static WebView webView;
    private static String initJson = "{}";
    private static String callbackObject = "KDeskCallbacks";
    private static String chatHost = "";
    private static ValueCallback<Uri[]> fileCallback;

    private KDeskPlugin() {}

    /* ───────── Unity → 네이티브 ───────── */

    public static void open(final Activity activity, final String chatUrl, final String init, final String callbackObj) {
        activity.runOnUiThread(() -> {
            if (dialog != null) return;
            callbackObject = callbackObj == null ? "KDeskCallbacks" : callbackObj;
            initJson = withDeviceLocale(init);
            chatHost = Uri.parse(chatUrl).getHost() == null ? "" : Uri.parse(chatUrl).getHost();
            try {
                show(activity, chatUrl);
            } catch (Throwable t) {
                Log.e(TAG, "open failed", t);
                dialog = null; webView = null;
                send("{\"type\":\"error\",\"message\":" + JSONObject.quote(String.valueOf(t.getMessage())) + "}");
                send("{\"type\":\"closed\"}");
            }
        });
    }

    public static void setToken(final String token) {
        final Activity a = UnityPlayer.currentActivity;
        if (a == null) return;
        a.runOnUiThread(() -> {
            try {
                JSONObject o = new JSONObject(initJson);
                o.put("token", token == null ? "" : token);
                initJson = o.toString();
            } catch (Exception ignored) {}
            if (webView != null) {
                webView.evaluateJavascript("window.KDesk&&window.KDesk.onNative({type:'token',token:" + JSONObject.quote(token == null ? "" : token) + "})", null);
            }
        });
    }

    public static void close() {
        final Activity a = UnityPlayer.currentActivity;
        if (a == null) return;
        a.runOnUiThread(KDeskPlugin::dismiss);
    }

    public static boolean isOpen() {
        return dialog != null;
    }

    /* ───────── 화면 ───────── */

    private static void show(final Activity activity, String chatUrl) {
        final Dialog d = new Dialog(activity, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
        d.requestWindowFeature(Window.FEATURE_NO_TITLE);
        final FrameLayout root = new FrameLayout(activity);
        root.setBackgroundColor(Color.parseColor("#7506C4"));   // 상태바·내비게이션바 여백 색 (문의 화면 헤더색)

        final WebView wv = new WebView(activity);
        wv.setBackgroundColor(Color.WHITE);
        root.addView(wv, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        d.setContentView(root);

        Window w = d.getWindow();
        if (w != null) {
            w.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
            w.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
            w.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);   // 상태바는 보이게 (게임 전체 화면이어도)
            w.setStatusBarColor(Color.parseColor("#7506C4"));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                w.setDecorFitsSystemWindows(false);
                root.setOnApplyWindowInsetsListener((v, insets) -> {
                    Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                    v.setPadding(i.left, i.top, i.right, i.bottom);
                    return WindowInsets.CONSUMED;
                });
            } else {
                root.setFitsSystemWindows(true);
            }
        }

        if ((activity.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);   // 디버그 빌드에서만 chrome://inspect
        }
        WebSettings s = wv.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportMultipleWindows(false);
        s.setUserAgentString(s.getUserAgentString() + " KDeskSDK/1.0.0");
        wv.addJavascriptInterface(new Bridge(), "KDeskBridge");

        wv.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                String scheme = u.getScheme() == null ? "" : u.getScheme();
                boolean sameHost = ("http".equals(scheme) || "https".equals(scheme)) && chatHost.equals(u.getHost());
                if (sameHost) return false;
                sendOpenUrl(u.toString());   // 외부 링크·게임 딥링크는 Unity 가 처리
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) showOffline(view, req.getUrl().toString());
            }
        });
        wv.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                try {
                    PickerFragment.start(activity, params.createIntent());
                } catch (Throwable t) {
                    Log.w(TAG, "file chooser failed", t);
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });

        d.setOnKeyListener((dlg, keyCode, event) -> {
            if (keyCode == KeyEvent.KEYCODE_BACK && event.getAction() == KeyEvent.ACTION_UP) {
                dismiss();   // 뒤로 가기 = 닫기 (문의 화면은 한 페이지)
                return true;
            }
            return false;
        });
        d.setOnDismissListener(x -> onDismissed());

        dialog = d;
        webView = wv;
        d.show();
        wv.loadUrl(chatUrl);
    }

    private static void showOffline(WebView view, String retryUrl) {
        String html = "<html><head><meta name='viewport' content='width=device-width,initial-scale=1'></head>"
            + "<body style='font-family:sans-serif;text-align:center;padding:30% 24px;color:#333'>"
            + "<p style='font-size:17px'>Network error</p><p style='color:#888'>Please check your connection.</p>"
            + "<p><button style='font-size:16px;padding:10px 24px' onclick=\"location.href=" + JSONObject.quote(retryUrl).replace('"', '\'') + "\">Retry</button></p>"
            + "<p><button style='font-size:15px;padding:8px 20px' onclick='KDeskBridge.call(\"close\",\"{}\")'>Close</button></p></body></html>";
        view.loadDataWithBaseURL(retryUrl, html, "text/html", "utf-8", retryUrl);
    }

    private static void dismiss() {
        if (dialog != null) {
            try { dialog.dismiss(); } catch (Throwable ignored) { onDismissed(); }
        }
    }

    private static void onDismissed() {
        if (dialog == null) return;
        dialog = null;
        if (webView != null) {
            webView.removeJavascriptInterface("KDeskBridge");
            webView.destroy();
            webView = null;
        }
        if (fileCallback != null) { fileCallback.onReceiveValue(null); fileCallback = null; }
        send("{\"type\":\"closed\"}");
    }

    /* ───────── 네이티브 → Unity ───────── */

    private static void send(String json) {
        try {
            UnityPlayer.UnitySendMessage(callbackObject, "OnNativeEvent", json);
        } catch (Throwable t) {
            Log.w(TAG, "UnitySendMessage failed: " + json, t);
        }
    }

    private static void sendOpenUrl(String url) {
        send("{\"type\":\"openUrl\",\"url\":" + JSONObject.quote(url) + "}");
    }

    private static String withDeviceLocale(String init) {
        try {
            JSONObject o = new JSONObject(init == null ? "{}" : init);
            JSONObject ctx = o.optJSONObject("context");
            if (ctx == null) { ctx = new JSONObject(); o.put("context", ctx); }
            if (!ctx.has("locale")) ctx.put("locale", Locale.getDefault().toLanguageTag());
            ctx.put("os_api", Build.VERSION.SDK_INT);
            return o.toString();
        } catch (Exception e) {
            return init == null ? "{}" : init;
        }
    }

    /** 웹(chat.html) → 앱 */
    static final class Bridge {
        @JavascriptInterface
        public String getInit() { return initJson; }

        @JavascriptInterface
        public void call(String action, String payload) {
            if (action == null) return;
            if ("close".equals(action)) { close(); return; }
            try {
                JSONObject o = new JSONObject(payload == null || payload.isEmpty() ? "{}" : payload);
                JSONObject ev = new JSONObject();
                Iterator<String> keys = o.keys();
                while (keys.hasNext()) { String k = keys.next(); ev.put(k, String.valueOf(o.get(k))); }
                ev.put("type", action);
                send(ev.toString());
            } catch (Exception e) {
                Log.w(TAG, "bad bridge payload: " + action + " " + payload, e);
            }
        }
    }

    /** 사진 선택 결과를 받기 위한 보이지 않는 Fragment (Dialog 는 onActivityResult 를 못 받아서) */
    public static final class PickerFragment extends Fragment {
        private static final int REQ = 7301;
        private Intent pending;

        static void start(Activity activity, Intent intent) {
            FragmentManager fm = activity.getFragmentManager();
            PickerFragment f = (PickerFragment) fm.findFragmentByTag(PICKER_TAG);
            if (f == null) {
                f = new PickerFragment();
                fm.beginTransaction().add(f, PICKER_TAG).commitAllowingStateLoss();
                fm.executePendingTransactions();
            }
            f.launch(intent);
        }

        void launch(Intent intent) {
            if (isAdded()) startActivityForResult(intent, REQ);
            else pending = intent;
        }

        @Override
        public void onCreate(Bundle savedInstanceState) {
            super.onCreate(savedInstanceState);
            if (pending != null) { startActivityForResult(pending, REQ); pending = null; }
        }

        @Override
        public void onActivityResult(int requestCode, int resultCode, Intent data) {
            if (requestCode != REQ) return;
            if (fileCallback != null) {
                fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
                fileCallback = null;
            }
        }
    }
}

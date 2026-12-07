package app.pulse.mobile;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

public final class MainActivity extends Activity {
    private static final String HOST = "pulse-vpp.vercel.app";
    static final String ORIGIN = "https://" + HOST;
    static final String ACTION_REMINDER = "app.pulse.reminders.OPEN_TODAY";
    static final String ACTION_WIDGET_TEMPO = "app.pulse.reminders.OPEN_TEMPO_TIMELINE";
    private static final String TODAY = ORIGIN + "/today";
    private static final String SAVED_ORIGIN = "pulse.web.origin";
    private static final int CHOOSE_FILE = 10;
    private FrameLayout root;
    private WebView web;
    private View offline;
    private String lastPage = TODAY;
    private String failedPage;
    private ValueCallback<Uri[]> fileResult;
    private ReminderAlarms alarms;
    private PulseBridge bridge;

    private void syncTimelineInWebView(WebView view, String url) {
        if (url == null || !TimelineWidget.installed(this)) return;
        var uri = Uri.parse(url);
        if (!isPulseOrigin(uri) || "/login".equals(uri.getPath()) || "/auth/signout".equals(uri.getPath())) return;
        var cached = TimelineWidget.snapshot(this);
        long started = System.currentTimeMillis();
        if (cached != null && started - cached.optLong("updatedAt") < 30_000) return;
        view.evaluateJavascript(String.format(java.util.Locale.ROOT, """
                (() => {
                    const bridge = window.PulseAndroid;
                    if (!bridge || window.pulseTimelineSync) return;
                    window.pulseTimelineSync = true;
                    const send = (status, snapshot) => bridge.postMessage(JSON.stringify({
                        id: 0, command: 'widgetSnapshot', value: { generation: %d, started: %d, status, snapshot },
                    }));
                    fetch('%s', { credentials: 'same-origin', cache: 'no-store', redirect: 'error' })
                        .then(async response => send(response.status, response.ok ? await response.json() : null))
                        .catch(() => send(0, null)).finally(() => { window.pulseTimelineSync = false; });
                })();
                """, TimelineWidget.generation(), started, TimelineWidgetRefresh.PATH), null);
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        alarms = new ReminderAlarms(this);
        alarms.createChannels();

        root = new FrameLayout(this);
        offline = offlineView();
        root.addView(offline, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        attachWebView();
        if (state == null || !ORIGIN.equals(state.getString(SAVED_ORIGIN)) || web.restoreState(state) == null) {
            web.loadUrl(ACTION_WIDGET_TEMPO.equals(getIntent().getAction()) ? ORIGIN + "/tempo?timeline=today" : TODAY);
        }
    }

    private void attachWebView() {
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(16, 23, 20));
        root.addView(web, 0, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        WebSettings settings = web.getSettings();
        // Pulse needs JavaScript. Main-frame navigation and the native bridge are scoped to its HTTPS origin.
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        bridge = new PulseBridge(this, web, alarms);
        web.setWebViewClient(new PulseWebViewClient());
        web.setWebChromeClient(new PulseChromeClient());
        web.setDownloadListener(this::download);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (ACTION_REMINDER.equals(intent.getAction())) web.loadUrl(TODAY);
        if (ACTION_WIDGET_TEMPO.equals(intent.getAction())) web.loadUrl(ORIGIN + "/tempo?timeline=today");
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        alarms.reschedule();
        var snapshot = TimelineWidget.snapshot(this);
        if (snapshot == null || System.currentTimeMillis() - snapshot.optLong("updatedAt") >= 30_000) {
            TimelineWidgetRefresh.enqueue(this);
        }
        String current = web.getUrl();
        if (current != null && isPulseOrigin(Uri.parse(current))) {
            syncTimelineInWebView(web, current);
            web.evaluateJavascript("window.dispatchEvent(new Event('pulse:android-resumed'))", null);
        }
    }

    @Override
    protected void onPause() {
        web.onPause();
        bridge.stopCoachVoice();
        CookieManager.getInstance().flush();
        TimelineWidgetRefresh.enqueue(this);
        super.onPause();
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        state.putString(SAVED_ORIGIN, ORIGIN);
        web.saveState(state);
        super.onSaveInstanceState(state);
    }

    @Override
    public void onBackPressed() {
        if (offline.getVisibility() == View.VISIBLE && web.canGoBack()) offline.setVisibility(View.GONE);
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (fileResult != null) fileResult.onReceiveValue(null);
        bridge.closeCoachVoice();
        root.removeView(web);
        web.destroy();
        super.onDestroy();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(requestCode, permissions, grants);
        bridge.permissionResult(requestCode);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == CHOOSE_FILE && fileResult != null) {
            fileResult.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
            fileResult = null;
        } else {
            bridge.activityResult(requestCode, resultCode, data);
        }
    }

    static boolean isPulseOrigin(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost())
                && (uri.getPort() == -1 || uri.getPort() == 443) && uri.getUserInfo() == null;
    }

    private final class PulseWebViewClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!request.isForMainFrame() || isPulseOrigin(url)) return false;
            if ("https".equals(url.getScheme()) || "http".equals(url.getScheme()) || "mailto".equals(url.getScheme())) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE));
                } catch (ActivityNotFoundException ignored) {
                    // No installed app can open this link.
                }
            }
            return true;
        }

        @Override
        public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
            Uri uri = Uri.parse(url);
            if (isPulseOrigin(uri) && ("/login".equals(uri.getPath()) || "/auth/signout".equals(uri.getPath()))) {
                alarms.clear();
                TimelineWidget.clear(MainActivity.this, true);
            }
            if (isPulseOrigin(uri) && "/auth/signout".equals(uri.getPath())) new ReminderLogs(MainActivity.this).clear();
            if (isPulseOrigin(uri) && "/today".equals(uri.getPath()) && TimelineWidget.snapshot(MainActivity.this) == null) {
                TimelineWidgetRefresh.enqueue(MainActivity.this);
            }
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            if (isPulseOrigin(Uri.parse(url))) lastPage = url;
            offline.setVisibility(View.GONE);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            syncTimelineInWebView(view, url);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame() || !isPulseOrigin(request.getUrl())) return;
            failedPage = request.getUrl().toString();
            offline.setVisibility(View.VISIBLE);
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view != web) return false;
            root.removeView(view);
            view.destroy();
            fileResult = null;
            bridge.closeCoachVoice();
            attachWebView();
            failedPage = lastPage;
            offline.setVisibility(View.VISIBLE);
            return true;
        }
    }

    private final class PulseChromeClient extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
            if (view.getUrl() == null || !isPulseOrigin(Uri.parse(view.getUrl()))) return false;
            if (fileResult != null) fileResult.onReceiveValue(null);
            try {
                startActivityForResult(params.createIntent(), CHOOSE_FILE);
                fileResult = result;
                return true;
            } catch (ActivityNotFoundException ignored) {
                fileResult = null;
                return false;
            }
        }
    }

    private View offlineView() {
        var column = new LinearLayout(this);
        column.setBackgroundColor(Color.rgb(16, 23, 20));
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER);
        int padding = Math.round(24 * getResources().getDisplayMetrics().density);
        column.setPadding(padding, padding, padding, padding);
        var message = new TextView(this);
        message.setText(R.string.connection_error);
        message.setGravity(Gravity.CENTER);
        message.setTextSize(16);
        column.addView(message);
        var retry = new Button(this);
        retry.setText(R.string.retry);
        retry.setAllCaps(false);
        retry.setOnClickListener(view -> web.loadUrl(failedPage == null ? TODAY : failedPage));
        column.addView(retry);
        column.setVisibility(View.GONE);
        return column;
    }

    private void download(String url, String agent, String disposition, String mimeType, long length) {
        Uri uri = Uri.parse(url);
        if (!isPulseOrigin(uri) || !"/api/export".equals(uri.getPath())) {
            Toast.makeText(this, R.string.download_unavailable, Toast.LENGTH_SHORT).show();
            return;
        }
        String name = URLUtil.guessFileName(url, disposition, mimeType);
        try {
            var request = new DownloadManager.Request(uri).setTitle(name)
                    .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    .addRequestHeader("User-Agent", agent);
            String cookie = CookieManager.getInstance().getCookie(url);
            if (cookie != null) request.addRequestHeader("Cookie", cookie);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
            }
            getSystemService(DownloadManager.class).enqueue(request);
        } catch (IllegalArgumentException | SecurityException unavailable) {
            Toast.makeText(this, R.string.download_unavailable, Toast.LENGTH_SHORT).show();
        }
    }
}

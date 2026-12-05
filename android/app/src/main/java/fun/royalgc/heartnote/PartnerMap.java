package fun.royalgc.heartnote;

import android.content.Context;
import android.net.Uri;
import android.view.MotionEvent;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.ByteArrayInputStream;
import java.util.Locale;

/** Loads the interactive map while the paired location page is open. */
final class PartnerMap extends FrameLayout {
    private static final String LOADING = "正在加载高德地图…";
    private final HeartStyle style;
    private final LinearLayout prompt;
    private final TextView hint;
    private final TextView retry;
    private final Runnable loadTimeout = this::fail;
    private WebView browser;
    private Uri point;
    private Uri loadedPoint;
    private boolean active;
    private boolean failed;

    PartnerMap(Context context, HeartStyle style) {
        super(context);
        this.style = style;
        setBackground(style.surface(HeartStyle.CARD, 12, HeartStyle.LINE));
        setClipToOutline(true);
        prompt = style.column();
        int inset = style.dp(12);
        prompt.setPadding(inset, inset, inset, inset);
        hint = style.label(LOADING, 13, HeartStyle.MUTED);
        hint.setAccessibilityLiveRegion(ACCESSIBILITY_LIVE_REGION_POLITE);
        retry = style.compactButton("重试加载地图", true, this::open);
        retry.setVisibility(GONE);
        style.add(prompt, hint, 0);
        style.add(prompt, retry, 7);
        addView(prompt, new FrameLayout.LayoutParams(-1, -2));
        setVisibility(GONE);
    }

    void showPoint(double latitude, double longitude) {
        // The OS supplies WGS84 coordinates. AMap applies its own coordinate conversion.
        point = Uri.parse("https://uri.amap.com/marker").buildUpon()
                .appendQueryParameter("position", String.format(Locale.ROOT, "%.7f,%.7f", longitude, latitude))
                .appendQueryParameter("name", "对方的位置")
                .appendQueryParameter("coordinate", "wgs84")
                .appendQueryParameter("src", "heart-note")
                .appendQueryParameter("callnative", "0")
                .build();
        setVisibility(VISIBLE);
        if (!active) return;
        if (browser != null && !point.equals(loadedPoint)) loadPoint();
        else if (browser == null && !failed) open();
    }

    void setActive(boolean active) {
        this.active = active;
        if (browser == null) return;
        if (active) browser.onResume();
        else browser.onPause();
    }

    void clearPoint() {
        point = null;
        close();
        setVisibility(GONE);
    }

    private void close() {
        removeCallbacks(loadTimeout);
        WebView old = browser;
        browser = null;
        loadedPoint = null;
        if (old != null) {
            removeView(old);
            old.destroy();
        }
        failed = false;
        retry.setVisibility(GONE);
        hint.setText(LOADING);
        prompt.setVisibility(VISIBLE);
    }

    private void open() {
        if (!active || point == null || browser != null) return;
        failed = false;
        retry.setVisibility(GONE);
        hint.setText(LOADING);
        try {
            browser = new WebView(getContext());
            browser.setSaveEnabled(false);
            browser.setContentDescription("对方的位置地图");
            WebSettings settings = browser.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setGeolocationEnabled(false);
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            CookieManager.getInstance().setAcceptThirdPartyCookies(browser, false);
            browser.setWebViewClient(new WebViewClient() {
                @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    return request.isForMainFrame() && !markerPage(request.getUrl());
                }

                @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    if (mapResource(request.getUrl())) return null;
                    return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
                }

                @Override public void onPageCommitVisible(WebView view, String url) {
                    if (browser != view || !markerPage(Uri.parse(url))) return;
                    removeCallbacks(loadTimeout);
                    prompt.setVisibility(GONE);
                    view.setVisibility(VISIBLE);
                    view.clearHistory();
                }

                @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (browser == view && request.isForMainFrame()) fail();
                }

                @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                    if (browser == view && request.isForMainFrame()) fail();
                }

                @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    if (browser == view) fail();
                    return true;
                }
            });
            browser.setOnTouchListener((view, event) -> {
                int action = event.getActionMasked();
                if (action == MotionEvent.ACTION_DOWN) view.getParent().requestDisallowInterceptTouchEvent(true);
                if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
                    view.getParent().requestDisallowInterceptTouchEvent(false);
                }
                return false;
            });
            browser.setVisibility(INVISIBLE);
            addView(browser, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, style.dp(400)));
            loadPoint();
        } catch (RuntimeException unavailable) {
            fail();
        }
    }

    private void loadPoint() {
        loadedPoint = point;
        removeCallbacks(loadTimeout);
        postDelayed(loadTimeout, 18000);
        browser.loadUrl(point.toString());
    }

    private void fail() {
        close();
        failed = true;
        retry.setVisibility(VISIBLE);
        hint.setText("高德地图暂时无法载入。");
    }

    private static boolean markerPage(Uri uri) {
        if (!"https".equals(uri.getScheme()) || uri.getPath() == null) return false;
        String host = uri.getHost(), path = uri.getPath();
        return "uri.amap.com".equals(host) && "/marker".equals(path)
                || "m.amap.com".equals(host) && path.startsWith("/share/index/")
                || ("ditu.amap.com".equals(host) || "www.amap.com".equals(host))
                && ("/regeo".equals(path) || "/__amap_cookie_probe/regeo".equals(path));
    }

    private static boolean mapResource(Uri uri) {
        String host = uri.getHost();
        return "https".equals(uri.getScheme()) && host != null
                && (host.endsWith(".amap.com") || "g.alicdn.com".equals(host)
                || "d.alicdn.com".equals(host) || "img.alicdn.com".equals(host));
    }
}

package fun.royalgc.heartnote;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.InsetDrawable;
import android.location.Location;
import android.net.Uri;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.ViewConfiguration;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.util.Collections;
import java.util.Locale;

/** Displays the paired partner's location only while the location page is active. */
final class PartnerMap extends FrameLayout {
    private static final String LOADING = "正在加载地图…";
    private static final String EMBED = "/ssr/embed/place";
    private static final Uri AMAP_EMBED = Uri.parse("https://www.amap.com" + EMBED);
    private final HeartStyle style;
    private final LinearLayout prompt;
    private final TextView hint;
    private final TextView retryButton;
    private final ImageButton recenterButton;
    private final int touchSlop;
    private final Runnable loadTimeout = this::loadFailed;
    private final Runnable updateAfterTouch = this::loadUpdate;
    private final float[] distance = new float[1];
    private WebView browser;
    private Uri embedPoint;
    private Uri legacyPoint;
    private Uri shownPoint;
    private double currentLat, currentLon, shownLat, shownLon;
    private int accuracy;
    private int zoom, shownZoom;
    private boolean active;
    private boolean failed;
    private boolean legacy;
    private boolean touching;
    private float downX, downY;
    private long loadVersion;

    PartnerMap(Context context, HeartStyle style) {
        super(context);
        this.style = style;
        touchSlop = ViewConfiguration.get(context).getScaledTouchSlop();
        setBackground(style.surface(0xFFF3E9E5, 18, HeartStyle.LINE));
        setClipToOutline(true);
        prompt = style.column();
        prompt.setGravity(Gravity.CENTER);
        prompt.setBackgroundColor(0xFFF3E9E5);
        int inset = style.dp(20);
        prompt.setPadding(inset, inset, inset, inset);
        hint = style.label(LOADING, 13, HeartStyle.MUTED);
        hint.setGravity(Gravity.CENTER);
        hint.setAccessibilityLiveRegion(ACCESSIBILITY_LIVE_REGION_POLITE);
        hint.setCompoundDrawables(null, style.icon(R.drawable.hn_location, 24, HeartStyle.WINE), null, null);
        hint.setCompoundDrawablePadding(style.dp(7));
        retryButton = style.compactButton("重试", false, this::retry);
        retryButton.setMinWidth(style.dp(72));
        retryButton.setMinHeight(style.dp(48));
        retryButton.setVisibility(GONE);
        prompt.addView(hint, new LinearLayout.LayoutParams(-1, -2));
        LinearLayout.LayoutParams retrySpace = new LinearLayout.LayoutParams(-2, -2);
        retrySpace.topMargin = style.dp(6);
        prompt.addView(retryButton, retrySpace);
        addView(prompt, new FrameLayout.LayoutParams(-1, -1));

        recenterButton = style.iconButton(R.drawable.location_recenter, "回到对方位置", this::recenter);
        recenterButton.setBackground(new InsetDrawable(
                style.selection(HeartStyle.CARD, 18, HeartStyle.LINE), style.dp(6)));
        int iconPadding = style.dp(15);
        recenterButton.setPadding(iconPadding, iconPadding, iconPadding, iconPadding);
        recenterButton.setTooltipText("回到对方位置");
        recenterButton.setVisibility(GONE);
        FrameLayout.LayoutParams recenterSpace = new FrameLayout.LayoutParams(style.dp(48), style.dp(48), Gravity.TOP | Gravity.END);
        recenterSpace.topMargin = style.dp(56);
        recenterSpace.setMarginEnd(style.dp(3));
        addView(recenterButton, recenterSpace);
    }

    void showPoint(double lat, double lon, int accuracy) {
        Uri next = markerUri(lat, lon);
        int nextZoom = accuracy > 600 ? 15 : accuracy > 150 ? 16 : 17;
        if (!next.equals(legacyPoint) || zoom != nextZoom) {
            legacyPoint = next;
            double[] display = ChinaMapCoordinate.displayPoint(lat, lon);
            embedPoint = display == null ? null : AMAP_EMBED.buildUpon()
                    .appendQueryParameter("lng", decimal(display[1]))
                    .appendQueryParameter("lat", decimal(display[0]))
                    .appendQueryParameter("name", "对方")
                    .appendQueryParameter("zoom", Integer.toString(nextZoom))
                    .appendQueryParameter("platform", "pc")
                    .appendQueryParameter("src", "heart-note")
                    .build();
        }
        currentLat = lat;
        currentLon = lon;
        this.accuracy = accuracy;
        zoom = nextZoom;
        if (!active || failed) return;
        if (browser == null) open();
        else if (!touching) loadUpdate();
    }

    void setActive(boolean active) {
        this.active = active;
        if (browser == null) return;
        if (active) browser.onResume();
        else browser.onPause();
    }

    void showEmpty(String message) {
        clearPoint();
        hint.setText(message);
    }

    void clearPoint() {
        embedPoint = null;
        legacyPoint = null;
        close();
    }

    void retry() {
        if (!active || legacyPoint == null || !failed) return;
        close();
        open();
    }

    boolean openExternal() {
        return legacyPoint != null && openInBrowser(legacyPoint);
    }

    private void close() {
        removeCallbacks(loadTimeout);
        removeCallbacks(updateAfterTouch);
        loadVersion++;
        WebView old = browser;
        browser = null;
        shownPoint = null;
        if (old != null) {
            removeView(old);
            old.destroy();
        }
        failed = false;
        legacy = false;
        touching = false;
        retryButton.setVisibility(GONE);
        recenterButton.setVisibility(GONE);
        hint.setText(LOADING);
        prompt.setVisibility(VISIBLE);
    }

    private void open() {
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
                    if (!request.isForMainFrame()) return !mapResource(request.getUrl());
                    Uri url = request.getUrl();
                    if (request.hasGesture() && externalLink(url)) {
                        if (!openInBrowser(url)) {
                            Toast.makeText(getContext(), "手机上没有可用的浏览器", Toast.LENGTH_SHORT).show();
                        }
                        return true;
                    }
                    return legacy ? !legacyPage(url) : !embedPage(url);
                }

                @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    if (mapResource(request.getUrl())) return null;
                    return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
                }

                @Override public void onPageCommitVisible(WebView view, String url) {
                    if (browser != view) return;
                    if (legacy && legacyPage(Uri.parse(url))) reveal();
                    else if (embedPage(Uri.parse(url))) awaitEmbed(view, loadVersion);
                }

                @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (browser == view && request.isForMainFrame()) loadFailed();
                }

                @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                    if (browser == view && request.isForMainFrame()) loadFailed();
                }

                @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    if (browser == view) fail();
                    return true;
                }
            });
            browser.setOnTouchListener((view, event) -> {
                int action = event.getActionMasked();
                if (action == MotionEvent.ACTION_DOWN) {
                    touching = true;
                    downX = event.getX();
                    downY = event.getY();
                    removeCallbacks(updateAfterTouch);
                } else if (!legacy && (action == MotionEvent.ACTION_POINTER_DOWN || action == MotionEvent.ACTION_MOVE
                        && Math.hypot(event.getX() - downX, event.getY() - downY) > touchSlop)) {
                    recenterButton.setVisibility(VISIBLE);
                } else if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
                    touching = false;
                    if (legacyPoint != null) postDelayed(updateAfterTouch, 700);
                }
                return false;
            });
            addView(browser, 0, new FrameLayout.LayoutParams(-1, -1));
            loadUpdate();
        } catch (RuntimeException unavailable) {
            fail();
        }
    }

    private void loadUpdate() {
        if (active && !touching && browser != null && legacyPoint != null && movedOnMap()) {
            loadPoint();
        }
    }

    private boolean movedOnMap() {
        if (shownPoint == null || (!legacy && zoom != shownZoom)) return true;
        if (shownPoint.equals(legacyPoint)) return false;
        // Avoid recentering on GPS jitter when both fixes fit within the reported accuracy.
        Location.distanceBetween(shownLat, shownLon, currentLat, currentLon, distance);
        return distance[0] >= Math.min(16, Math.max(1, accuracy / 2f));
    }

    private void recenter() {
        if (active && browser != null && legacyPoint != null) loadPoint();
    }

    private void loadPoint() {
        legacy = legacy || embedPoint == null;
        shownPoint = legacyPoint;
        shownLat = currentLat;
        shownLon = currentLon;
        shownZoom = zoom;
        loadVersion++;
        recenterButton.setVisibility(GONE);
        hint.setText(LOADING);
        prompt.setVisibility(VISIBLE);
        removeCallbacks(loadTimeout);
        postDelayed(loadTimeout, legacy ? 14000 : 11000);
        browser.loadUrl((legacy ? legacyPoint : embedPoint).toString(),
                Collections.singletonMap("Cache-Control", "no-store"));
    }

    private void awaitEmbed(WebView view, long version) {
        if (view != browser || version != loadVersion || legacy || prompt.getVisibility() != VISIBLE) return;
        // AMap renders bitmap tiles on devices whose WebView cannot use WebGL.
        view.evaluateJavascript("Boolean(document.querySelector('.amap-layers canvas, .amap-layer-tile')"
                + " && document.querySelector('.amap-marker'))", ready -> {
            if (view != browser || version != loadVersion || legacy) return;
            if ("true".equals(ready)) reveal();
            else postDelayed(() -> awaitEmbed(view, version), 350);
        });
    }

    private void reveal() {
        removeCallbacks(loadTimeout);
        prompt.setVisibility(GONE);
        browser.clearHistory();
    }

    private void loadFailed() {
        if (browser == null) return;
        if (legacy) fail();
        else {
            legacy = true;
            loadPoint();
        }
    }

    private void fail() {
        close();
        failed = true;
        retryButton.setVisibility(VISIBLE);
        hint.setText("地图暂时无法载入");
    }

    private boolean openInBrowser(Uri url) {
        try {
            getContext().startActivity(new Intent(Intent.ACTION_VIEW, url));
            return true;
        } catch (ActivityNotFoundException | SecurityException unavailable) {
            return false;
        }
    }

    private static Uri markerUri(double lat, double lon) {
        return Uri.parse("https://uri.amap.com/marker").buildUpon()
                .appendQueryParameter("position", decimal(lon) + "," + decimal(lat))
                .appendQueryParameter("name", "对方的位置")
                .appendQueryParameter("coordinate", "wgs84")
                .appendQueryParameter("src", "heart-note")
                .appendQueryParameter("callnative", "0")
                .build();
    }

    private static String decimal(double value) { return String.format(Locale.ROOT, "%.6f", value); }

    private static boolean embedPage(Uri uri) {
        return "https".equals(uri.getScheme()) && "www.amap.com".equals(uri.getHost()) && EMBED.equals(uri.getPath());
    }

    private static boolean legacyPage(Uri uri) {
        if (!"https".equals(uri.getScheme()) || uri.getPath() == null) return false;
        String host = uri.getHost(), path = uri.getPath();
        return "uri.amap.com".equals(host) && "/marker".equals(path)
                || "m.amap.com".equals(host) && path.startsWith("/share/index/")
                || ("ditu.amap.com".equals(host) || "www.amap.com".equals(host))
                && ("/regeo".equals(path) || "/__amap_cookie_probe/regeo".equals(path));
    }

    private static boolean externalLink(Uri uri) {
        if (!"https".equals(uri.getScheme()) || uri.getPath() == null) return false;
        String host = uri.getHost(), path = uri.getPath();
        return "www.amap.com".equals(host) && (path.startsWith("/ssr/place/") || "/ssr/dir".equals(path))
                || "map.amap.com".equals(host) && "/doc/serviceitem.html".equals(path);
    }

    private static boolean mapResource(Uri uri) {
        String host = uri.getHost();
        return "https".equals(uri.getScheme()) && host != null
                && (host.endsWith(".amap.com") || host.endsWith(".is.autonavi.com") || "g.alicdn.com".equals(host)
                || "d.alicdn.com".equals(host) || "img.alicdn.com".equals(host) || "o.alicdn.com".equals(host));
    }
}

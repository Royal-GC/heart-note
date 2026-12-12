package fun.royalgc.heartnote;

import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.function.Supplier;
import org.json.JSONObject;

final class HomePage extends FrameLayout {
    private static final String HOME_URL = HeartApi.SITE + "home.html";
    private static final String STUDIO_URL = HeartApi.SITE + "knit-room/assets/compact-tripo/index.html?look=story&portrait=";
    private final Supplier<String> token;
    private final Runnable openMeals;
    private final TextView status;
    private WebView view;
    private boolean open;
    private boolean loaded;
    private boolean failed;

    HomePage(Context context, Supplier<String> token) {
        this(context, token, () -> {});
    }

    HomePage(Context context, Supplier<String> token, Runnable openMeals) {
        super(context);
        this.token = token;
        this.openMeals = openMeals;
        setBackgroundColor(0xFFFFF3E8);
        status = new TextView(context);
        status.setGravity(Gravity.CENTER);
        status.setTextColor(0xFF785A70);
        status.setTextSize(15);
        status.setOnClickListener(button -> { if (view != null && failed) load(); });
        addView(status, new LayoutParams(-1, -1));
    }

    void setOpen(boolean state) {
        if (open == state) return;
        open = state;
        if (view == null && state) createPage();
        else if (state && failed) load();
        if (view == null) return;
        if (state) view.onResume();
        if (loaded) publishSession();
        if (!state) view.onPause();
    }

    private void publishSession() {
        String credential = open ? token.get() : "";
        WebView browser = view;
        browser.evaluateJavascript("typeof window.heartHomeNative === 'function' && (window.heartHomeNative(" + JSONObject.quote(credential) + ", 'android'), true)", result -> {
            if (view != browser) return;
            if ("true".equals(result) && !failed) {
                browser.setVisibility(View.VISIBLE);
                status.setVisibility(View.GONE);
            } else if (open && !failed) unavailable();
        });
    }

    private boolean askingToLeave;

    void leave(Runnable proceed) {
        if (view == null || !loaded || failed) { proceed.run(); return; }
        if (askingToLeave) return;
        askingToLeave = true;
        WebView current = view;
        current.evaluateJavascript("Boolean(window.heartHomeDirty?.())", result -> {
            if (current != view || !open) { askingToLeave = false; return; }
            if (!"true".equals(result)) { askingToLeave = false; proceed.run(); return; }
            new AlertDialog.Builder(getContext()).setMessage("要保留未保存的修改吗？")
                .setNeutralButton("继续编辑", (dialog, which) -> {})
                .setPositiveButton("保留草稿", (dialog, which) ->
                    current.evaluateJavascript("window.heartHomeKeepDraft(true)", value -> proceed.run()))
                .setNegativeButton("放弃修改", (dialog, which) ->
                    current.evaluateJavascript("window.heartHomeKeepDraft(false)", value -> proceed.run()))
                .setOnDismissListener(dialog -> askingToLeave = false).show();
        });
    }

    private void createPage() {
        WebView page = new WebView(getContext());
        view = page;
        page.setBackgroundColor(0xFFFFF3E8);
        page.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = page.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setSupportZoom(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        page.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView browser, WebResourceRequest request) {
                return readBundledScene(request);
            }

            @Override public boolean shouldOverrideUrlLoading(WebView browser, WebResourceRequest request) {
                String target = request.getUrl().toString();
                boolean fromHome = request.isForMainFrame() && open && browser == view && HOME_URL.equals(browser.getUrl());
                if (fromHome && "heartnote://meals".equals(target)) {
                    post(openMeals);
                    return true;
                }
                if (fromHome && loaded && !failed && request.hasGesture() && !request.isRedirect()
                        && ("heartnote://studio/chao".equals(target) || "heartnote://studio/xuan".equals(target))) {
                    String portrait = "heartnote://studio/chao".equals(target) ? "chao" : "xuan";
                    try {
                        getContext().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(STUDIO_URL + portrait))
                                .addCategory(Intent.CATEGORY_BROWSABLE));
                    } catch (ActivityNotFoundException | SecurityException unavailable) {
                        browser.evaluateJavascript("window.heartHomeStudioFailed?.()", null);
                    }
                    return true;
                }
                return !allowed(request.getUrl());
            }

            @Override public void onPageFinished(WebView browser, String url) {
                if (allowed(Uri.parse(url)) && !failed) {
                    loaded = true;
                    publishSession();
                }
            }

            @Override public void onReceivedError(WebView browser, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) unavailable();
            }

            @Override public void onReceivedHttpError(WebView browser, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame()) unavailable();
            }
        });
        addView(page, 0, new LayoutParams(-1, -1));
        load();
    }

    private void load() {
        failed = false;
        loaded = false;
        status.setText("正在打开小家…");
        status.setVisibility(View.VISIBLE);
        view.loadUrl(HOME_URL);
    }

    private void unavailable() {
        failed = true;
        loaded = false;
        status.setText("小家暂时打不开，点这里重试");
        status.setVisibility(View.VISIBLE);
    }

    private static boolean allowed(Uri url) {
        return HOME_URL.equals(url.toString());
    }

    private WebResourceResponse readBundledScene(WebResourceRequest request) {
        if (!"GET".equals(request.getMethod())) return null;
        Uri url = request.getUrl();
        String name = url.getLastPathSegment();
        // Cache-busting retries address the same file in this installed bundle.
        String resourceUrl = url.buildUpon().clearQuery().fragment(null).build().toString();
        if (name == null || !(HeartApi.SITE + name).equals(resourceUrl)) return null;
        String mime;
        if (name.equals("home.html")) mime = "text/html";
        else if (name.equals("home.css")) mime = "text/css";
        else if (name.matches("home(?:-[a-z0-9-]+)?[.]js")) mime = "application/javascript";
        else if (name.matches("home-[a-z0-9-]+[.]webp")) mime = "image/webp";
        else return null;
        try {
            InputStream data = getContext().getAssets().open("home/" + name);
            return new WebResourceResponse(mime, name.endsWith(".webp") ? null : "UTF-8", 200, "OK",
                    Collections.singletonMap("Content-Security-Policy", "default-src 'self'; img-src 'self' blob:; object-src 'none'; frame-src 'none'"), data);
        } catch (IOException unavailable) {
            // Let the scene loader recover with its matching legacy set.
            return new WebResourceResponse(mime, null, 404, "Not Found", Collections.emptyMap(), null);
        }
    }

    public void destroy() {
        if (view == null) return;
        removeView(view);
        view.stopLoading();
        view.destroy();
        view = null;
        loaded = false;
    }
}

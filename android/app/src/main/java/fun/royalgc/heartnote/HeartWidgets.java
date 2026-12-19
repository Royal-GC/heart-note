package fun.royalgc.heartnote;

import android.app.AlertDialog;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.util.TypedValue;
import android.view.View;
import android.os.Looper;
import android.widget.RemoteViews;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import org.json.JSONException;
import org.json.JSONObject;

public abstract class HeartWidgets extends AppWidgetProvider {
    static final String ANNIVERSARY = "anniversary", MISS = "miss", LOCATION = "location", HOME = "home";
    private static final String SNAPSHOT = "widget-snapshot", OWNER = "widget-owner";
    private static final int REFRESH_JOB = 18446;
    private static final String UPDATED = "widget-updated";
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final ExecutorService NETWORK = Executors.newSingleThreadExecutor();
    private static final DateTimeFormatter CLOCK = DateTimeFormatter.ofPattern("HH:mm", Locale.CHINA)
            .withZone(ChatView.ANNIVERSARY_ZONE);
    private enum Outcome { OK, RETRY, EXPIRED, INACTIVE }
    private static Request active;
    private static final class Request {
        final String token;
        final List<Consumer<Outcome>> callbacks = new ArrayList<>();
        boolean changed;
        Request(String token) { this.token = token; }
    }

    private enum Card {
        ANNIVERSARY_CARD(Anniversary.class, ANNIVERSARY, "纪念日", R.drawable.hn_heart, R.drawable.widget_anniversary_bg),
        ANNIVERSARY_PHOTO(AnniversaryLarge.class, ANNIVERSARY, "纪念日合照", R.drawable.hn_heart, R.drawable.widget_anniversary_bg),
        MISS_CARD(Miss.class, MISS, "想你了", R.drawable.hn_heart, R.drawable.widget_miss_bg),
        LOCATION_CARD(Location.class, LOCATION, "对方位置", R.drawable.hn_location, R.drawable.widget_location_bg),
        LOCATION_MAP(LocationLarge.class, LOCATION, "对方位置地图", R.drawable.hn_location, R.drawable.widget_location_bg),
        HOME_CARD(Home.class, HOME, "小家门牌", R.drawable.hn_home, R.drawable.widget_home_bg);

        final Class<? extends HeartWidgets> provider;
        final String route, title;
        final int icon, background;

        Card(Class<? extends HeartWidgets> provider, String route, String title, int icon, int background) {
            this.provider = provider;
            this.route = route;
            this.title = title;
            this.icon = icon;
            this.background = background;
        }

        int[] ids(Context context, AppWidgetManager manager) {
            return manager.getAppWidgetIds(new ComponentName(context, provider));
        }
    }

    abstract Card card();

    public static final class Anniversary extends HeartWidgets {
        @Override Card card() { return Card.ANNIVERSARY_CARD; }
    }
    public static final class AnniversaryLarge extends HeartWidgets {
        @Override Card card() { return Card.ANNIVERSARY_PHOTO; }
    }

    public static final class Miss extends HeartWidgets {
        @Override Card card() { return Card.MISS_CARD; }
    }

    public static final class Location extends HeartWidgets {
        @Override Card card() { return Card.LOCATION_CARD; }
    }

    public static final class LocationLarge extends HeartWidgets {
        @Override Card card() { return Card.LOCATION_MAP; }
    }
    public static final class Home extends HeartWidgets {
        @Override Card card() { return Card.HOME_CARD; }
    }

    static void offerPin(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null || !manager.isRequestPinAppWidgetSupported()) {
            showLauncherGuide(context);
            return;
        }
        Card[] cards = Card.values();
        String[] names = new String[cards.length];
        for (int index = 0; index < cards.length; index++) names[index] = cards[index].title;
        new AlertDialog.Builder(context).setTitle("添加桌面小组件")
                .setItems(names, (dialog, selection) -> {
                    ComponentName provider = new ComponentName(context, cards[selection].provider);
                    try {
                        if (manager.requestPinAppWidget(provider, null, null)) return;
                    } catch (IllegalStateException unavailable) {
                        // The launcher may no longer accept a request from this activity.
                    }
                    showLauncherGuide(context);
                })
                .setNeutralButton("手动添加", (dialog, which) -> showLauncherGuide(context))
                .setNegativeButton("取消", null).show();
    }

    private static void showLauncherGuide(Context context) {
        new AlertDialog.Builder(context).setTitle("桌面小组件")
                .setMessage("长按桌面空白处，从小组件列表找到心上铃。")
                .setPositiveButton("好", null).show();
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        render(context, manager, ids, card(), snapshot(context));
        if (token(context).isEmpty()) return;
        // The launcher can be online even if JobScheduler is waiting for an
        // Internet validation probe. Try the actual endpoint once on pin/update.
        PendingResult pending = goAsync();
        Context app = context.getApplicationContext();
        // Keep the receiver alive for the background map too. A launcher can
        // otherwise kill the process between the text update and the bitmap.
        class Delivery implements Runnable {
            private boolean finished;
            private final Runnable deadline = () -> {
                scheduleRetry(app);
                run();
            };
            @Override public void run() {
                if (finished) return;
                finished = true;
                MAIN.removeCallbacks(deadline);
                WidgetPictures.stopWaiting(this);
                if (pending != null) pending.finish();
            }
            void received(Outcome outcome) {
                if (finished) return;
                if (outcome == Outcome.OK && LOCATION.equals(card().route)) WidgetPictures.afterMap(this);
                else run();
            }
        }
        Delivery delivery = new Delivery();
        MAIN.postDelayed(delivery.deadline, 8500);
        refresh(app, false, delivery::received);
    }

    @Override public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        render(context, manager, new int[]{id}, card(), snapshot(context));
        if (card().route.equals(LOCATION)) requestRefresh(context);
    }

    @Override public void onDeleted(Context context, int[] ids) {
        if (!hasWidgets(context)) context.getSystemService(JobScheduler.class).cancel(REFRESH_JOB);
    }

    private static boolean hasWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return false;
        for (Card card : Card.values()) {
            if (card.ids(context, manager).length > 0) return true;
        }
        return false;
    }

    static void requestRefresh(Context context) { refresh(context, false, null); }

    static void previewCover(Context context, boolean changed) {
        refresh(context, changed, null, true);
    }

    static Bitmap cover(Context context) {
        return WidgetPictures.cover(snapshot(context));
    }

    static void afterChange(Context context) { refresh(context, true, null); }

    static void refreshFromSettings(Context context, Consumer<String> result) {
        refresh(context, false, outcome -> {
            switch (outcome) {
                case OK: result.accept("桌面小组件已更新"); break;
                case RETRY: result.accept("暂时连不上，稍后会重试"); break;
                case EXPIRED: result.accept("请先确认配对状态"); break;
                default: result.accept("请先添加桌面小组件");
            }
        });
    }

    static String status(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return "请在支持小组件的桌面上添加";
        List<String> labels = new ArrayList<>();
        int count = 0;
        for (Card card : Card.values()) {
            int size = card.ids(context, manager).length;
            count += size;
            if (size > 0) labels.add(card.title);
        }
        if (count == 0) return "可添加纪念日、想你了、对方位置和小家门牌";
        String stamp = snapshot(context) == null ? "" : lastUpdate(context);
        return "已添加 " + count + " 个 · " + String.join("、", labels)
                + (stamp.isEmpty() ? "\n等待同步" : "\n更新于 " + stamp);
    }

    private static String lastUpdate(Context context) {
        long time = HeartApi.settings(context).getLong(UPDATED, 0);
        if (time <= 0) return "";
        Instant instant = Instant.ofEpochMilli(time);
        LocalDate date = instant.atZone(ChatView.ANNIVERSARY_ZONE).toLocalDate();
        return (date.equals(LocalDate.now(ChatView.ANNIVERSARY_ZONE)) ? "" :
                date.getMonthValue() + "月" + date.getDayOfMonth() + "日 ") + CLOCK.format(instant);
    }

    // App lifecycle, receiver and job callbacks all enter on the main thread.
    // One read supplies all providers. A write during that read queues one
    // follow-up so pre-write data cannot win the race.
    private static void refresh(Context context, boolean changed, Consumer<Outcome> callback) {
        refresh(context, changed, callback, false);
    }

    private static void refresh(Context context, boolean changed, Consumer<Outcome> callback, boolean preview) {
        Context app = context.getApplicationContext();
        String credential = token(app);
        if (credential.isEmpty() || (!preview && !hasWidgets(app))) {
            if (callback != null) callback.accept(Outcome.INACTIVE);
            return;
        }
        if (active != null && active.token.equals(credential)) {
            if (callback != null) active.callbacks.add(callback);
            active.changed |= changed;
            return;
        }
        Request request = new Request(credential);
        active = request;
        if (callback != null) request.callbacks.add(callback);
        NETWORK.execute(() -> {
            try {
                JSONObject previous = snapshot(app);
                String key = previous != null && previous.has("coverJPEG") ? previous.optString("coverKey") : "";
                String query = key.matches("[a-f0-9]{64}") ? "?known=" + key : "";
                JSONObject data = HeartApi.request("/widget/cards" + query, credential, null);
                if (!query.isEmpty() && key.equals(data.optString("coverKey")) && !data.has("coverJPEG"))
                    data.put("coverJPEG", previous.getString("coverJPEG"));
                WidgetPictures.cover(data);
                MAIN.post(() -> finish(app, request, data, Outcome.OK));
            } catch (HeartApi.ApiException error) {
                boolean invalid = error.status == 401 || error.status == 403;
                MAIN.post(() -> finish(app, request, null, invalid ? Outcome.EXPIRED : Outcome.RETRY));
            } catch (Exception unavailable) {
                MAIN.post(() -> finish(app, request, null, Outcome.RETRY));
            }
        });
    }

    private static void finish(Context app, Request request, JSONObject data, Outcome outcome) {
        boolean current = active == request;
        if (current) active = null;
        if (!current || !request.token.equals(token(app))) {
            outcome = Outcome.INACTIVE;
        } else {
            SharedPreferences.Editor edit = HeartApi.settings(app).edit();
            if (outcome == Outcome.OK) {
                edit.putString(OWNER, binding(request.token)).putString(SNAPSHOT, data.toString())
                        .putLong(UPDATED, System.currentTimeMillis()).apply();
            } else if (outcome == Outcome.EXPIRED) {
                edit.remove(OWNER).remove(SNAPSHOT).remove(UPDATED).apply();
            } else {
                // Decoration can survive an outage. Never present a cached
                // position as a fresh fix after losing contact with the server.
                JSONObject previous = snapshot(app);
                if (previous != null) {
                    previous.remove("peerLocation");
                    edit.putString(SNAPSHOT, previous.toString()).apply();
                }
                scheduleRetry(app);
            }
            renderAll(app);
            if (outcome == Outcome.OK) updatePlace(app, data, request.token);
            else WidgetPictures.clearPlace();
            if (request.changed && outcome != Outcome.EXPIRED) previewCover(app, false);
        }
        for (Consumer<Outcome> callback : request.callbacks) callback.accept(outcome);
        // A foreground read may have beaten a scheduled retry. Finish any
        // joined JobService first, then discard stale pending work.
        if (outcome == Outcome.OK || outcome == Outcome.EXPIRED) {
            JobScheduler jobs = app.getSystemService(JobScheduler.class);
            if (jobs.getPendingJob(REFRESH_JOB) != null) jobs.cancel(REFRESH_JOB);
        }
    }

    private static void scheduleRetry(Context context) {
        if (!hasWidgets(context) || token(context).isEmpty()) return;
        JobScheduler scheduler = context.getSystemService(JobScheduler.class);
        if (scheduler.getPendingJob(REFRESH_JOB) != null) return;
        JobInfo job = new JobInfo.Builder(REFRESH_JOB, new ComponentName(context, RefreshJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setBackoffCriteria(30000L, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
                .build();
        scheduler.schedule(job);
    }

    static void clear(Context context) {
        context.getSystemService(JobScheduler.class).cancel(REFRESH_JOB);
        active = null;
        WidgetPictures.clearPlace();
        WidgetPictures.cover(null);
        HeartApi.settings(context).edit().remove(SNAPSHOT).remove(OWNER).remove(UPDATED).apply();
        renderAll(context);
    }

    static String destination(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        if (data == null || !"heartnote".equals(data.getScheme())) return "";
        for (Card card : Card.values()) {
            if (data.toString().equals("heartnote://" + card.route)) return card.route;
        }
        return "";
    }

    private static void updatePlace(Context app, JSONObject data, String session) {
        AppWidgetManager manager = AppWidgetManager.getInstance(app);
        JSONObject fix = data.optJSONObject("peerLocation");
        boolean map = Card.LOCATION_MAP.ids(app, manager).length > 0;
        if (fix == null || (!map && Card.LOCATION_CARD.ids(app, manager).length == 0)) {
            WidgetPictures.clearPlace();
            return;
        }
        WidgetPictures.load(app, fix, map, () -> {
            if (session.equals(token(app))) renderAll(app);
        });
    }

    private static void renderAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        JSONObject data = snapshot(context);
        for (Card card : Card.values()) render(context, manager, card.ids(context, manager), card, data);
    }

    private static void render(Context context, AppWidgetManager manager, int[] ids, Card card, JSONObject data) {
        if (ids.length == 0) return;
        String[] summary = summary(card, data, LocalDate.now(ChatView.ANNIVERSARY_ZONE));
        for (int id : ids) {
            Bundle options = manager.getAppWidgetOptions(id);
            // Phones typically report the tall portrait height and the short
            // landscape height in one bundle. Use the visible orientation.
            int width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 150);
            int height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 130);
            if (context.getResources().getConfiguration().orientation == android.content.res.Configuration.ORIENTATION_LANDSCAPE) {
                width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, width);
            } else {
                height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, height);
            }
            renderCard(context, manager, id, card, summary, data, data == null ? "" : lastUpdate(context), width, height);
        }
    }

    private static void renderCard(Context context, AppWidgetManager manager, int id, Card card, String[] summary, JSONObject data,
                                   String stamp, int width, int height) {
        float scale = Math.max(1, context.getResources().getConfiguration().fontScale);
        boolean anniversary = ANNIVERSARY.equals(card.route), location = LOCATION.equals(card.route);
        boolean full = card == Card.LOCATION_MAP || card == Card.ANNIVERSARY_PHOTO;
        Bitmap picture = null;
        if (full && data != null && width >= 192) {
            picture = anniversary ? WidgetPictures.cover(data) : WidgetPictures.map(data.optJSONObject("peerLocation"));
        }
        int available = picture == null ? width : (width - 20) * 10 / 21;
        boolean narrow = available / scale < 133;
        boolean compact = height / scale < (narrow ? 140 : 122);
        int horizontal = compact || narrow ? 8 : 12, vertical = compact ? 6 : 10;
        int innerWidth = width - 2 * horizontal;
        int columnWidth = Math.max(64, (innerWidth - 4) * 11 / 21);
        int columnHeight = Math.max(64, height - vertical * 2);
        int topHeight = height - vertical - 60;
        boolean tall = picture != null && width >= 208 && height >= 166 && scale < 1.38f;
        if (tall && anniversary) {
            // Reserve room for the day count, then choose the larger of
            // two possible prints at the natural aspect ratio of this JPEG.
            float aspect = (float) picture.getWidth() / picture.getHeight();
            tall = Math.min(innerWidth, topHeight * aspect) > Math.min(columnWidth, columnHeight * aspect);
        } else if (tall) {
            tall = width < height * 1.55f;
        }
        RemoteViews view = new RemoteViews(context.getPackageName(),
                tall ? R.layout.heart_widget_tall : R.layout.heart_widget);
        String title = location ? "对方位置" : anniversary ? "纪念日" : card.title;
        view.setTextViewText(R.id.widget_title, title);
        view.setImageViewResource(R.id.widget_icon, card.icon);
        if (!tall) {
            view.setImageViewResource(R.id.widget_motif, card.icon);
            view.setViewVisibility(R.id.widget_motif, picture == null ? View.VISIBLE : View.GONE);
        }
        view.setInt(R.id.widget_surface, "setBackgroundResource", card.background);
        float density = context.getResources().getDisplayMetrics().density;
        int x = Math.round(density * horizontal), y = Math.round(density * vertical);
        int bottom = tall ? Math.round(density * 2) : y;
        view.setViewPadding(R.id.widget_surface, x, y, x, bottom);
        view.setViewVisibility(R.id.widget_picture, picture == null ? View.GONE : View.VISIBLE);
        if (picture != null) {
            int w = tall ? innerWidth : columnWidth;
            int h = tall ? topHeight : columnHeight;
            view.setImageViewBitmap(R.id.widget_picture, location
                    ? WidgetPictures.mapFrame(picture, w, h)
                    : WidgetPictures.photoFrame(picture, w, h));
        } else {
            view.setImageViewBitmap(R.id.widget_picture, null);
        }
        int accent = location ? 0xFF24685E : card == Card.MISS_CARD ? 0xFFA9432A :
                card == Card.HOME_CARD ? 0xFF704783 : 0xFFA42E50;
        view.setTextColor(R.id.widget_title, accent);
        view.setTextColor(R.id.widget_primary, anniversary ? accent : 0xFF412A36);
        view.setTextColor(R.id.widget_detail, location ? accent : 0xFF765969);
        view.setInt(R.id.widget_icon, "setColorFilter", accent);
        if (!tall) view.setInt(R.id.widget_motif, "setColorFilter", accent);
        int size = compact ? 15 : narrow ? 17 : 19;
        if (anniversary && summary[0].startsWith("第")) size = compact ? 17 : narrow ? 20 : 25;
        if (card == Card.MISS_CARD && summary[0].matches("[0-9]{2}:[0-9]{2}")) size = compact ? 22 : narrow ? 27 : 32;
        if (location) size = compact ? 13 : narrow ? 15 : 17;
        if (narrow && compact && card == Card.HOME_CARD) size = 13;
        if (narrow && compact && anniversary) size = 15;
        view.setTextViewTextSize(R.id.widget_primary, TypedValue.COMPLEX_UNIT_SP, size);
        view.setTextViewTextSize(R.id.widget_title, TypedValue.COMPLEX_UNIT_SP, compact || narrow ? 11 : 13);
        view.setTextViewTextSize(R.id.widget_detail, TypedValue.COMPLEX_UNIT_SP, compact ? 10 : 12);
        String foot = "";
        if (!compact) {
            if (full && anniversary && picture == null && data != null) foot = "在设置中添加合照";
            else if (location && full && picture == null && data != null && data.optJSONObject("peerLocation") != null)
                foot = "轻点查看地图";
            else if (!stamp.isEmpty() && card == Card.HOME_CARD)
                foot = (narrow && stamp.contains("月") ? "" : "更新于 ") + stamp;
        }
        if (!tall) {
            view.setViewVisibility(R.id.widget_time, foot.isEmpty() ? View.GONE : View.VISIBLE);
            view.setTextViewText(R.id.widget_time, foot);
            view.setTextColor(R.id.widget_time, accent);
        } else {
            // Both labels are single-line in the bottom row on a square launcher.
            view.setTextViewTextSize(R.id.widget_detail, TypedValue.COMPLEX_UNIT_SP, narrow ? 10 : 11);
            view.setTextViewTextSize(R.id.widget_primary, TypedValue.COMPLEX_UNIT_SP,
                    anniversary ? (narrow ? 20 : 24) : (narrow ? 15 : 17));
        }
        view.setContentDescription(R.id.widget_surface, card.title + "，" + summary[0] + "，" + summary[1]);
        String primary = summary[0], subtitle = summary[1];
        if (tall && location && subtitle.endsWith(" 更新")) subtitle = subtitle.substring(0, subtitle.length() - 3);
        if (narrow) {
            if (anniversary && primary.startsWith("第")) primary = primary.replace(" ", "");
            if (compact && card == Card.HOME_CARD && !stamp.isEmpty() && data != null && data.optJSONObject("peerHome") != null)
                subtitle = stamp + " 更新";
            if (compact && anniversary) subtitle = subtitle.replace(" 起", "");
        }
        view.setTextViewText(R.id.widget_primary, primary);
        view.setTextViewText(R.id.widget_detail, subtitle);
        Intent open = new Intent(context, MainActivity.class)
                .setData(Uri.parse("heartnote://" + card.route))
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent action = PendingIntent.getActivity(context, 410 + card.ordinal(), open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        view.setOnClickPendingIntent(R.id.widget_surface, action);
        manager.updateAppWidget(id, view);
    }

    private static String[] summary(Card card, JSONObject data, LocalDate today) {
        if (data == null) return new String[]{"等待同步", "轻点打开心上铃"};
        switch (card) {
            case ANNIVERSARY_CARD:
            case ANNIVERSARY_PHOTO:
                try {
                    LocalDate start = LocalDate.parse(data.optString("anniversary", ""));
                    long days = Math.max(1, 1 + ChronoUnit.DAYS.between(start, today));
                    return new String[]{"第 " + days + " 天", start.toString().replace('-', '.') + " 起"};
                } catch (java.time.DateTimeException invalid) {
                    return new String[]{"一起选个日子", "设置纪念日"};
                }
            case MISS_CARD:
                try {
                    Instant sent = Instant.parse(data.optString("lastMissAt", ""));
                    return new String[]{CLOCK.format(sent), day(sent, today) + " · 对方发来"};
                } catch (java.time.DateTimeException empty) {
                    return new String[]{"等待一颗心", "还没收到「想你了」"};
                }
            case LOCATION_CARD:
            case LOCATION_MAP:
                JSONObject fix = data.optJSONObject("peerLocation");
                if (fix != null) {
                    try {
                        Instant time = Instant.parse(fix.optString("at"));
                        return new String[]{WidgetPictures.name(fix), day(time, today) + " " + CLOCK.format(time) + " 更新"};
                    } catch (java.time.DateTimeException ignored) {}
                }
                return new String[]{data.has("peerLocation") ? "暂无共享位置" : "位置待更新", "轻点进入位置页"};
            case HOME_CARD:
                JSONObject home = data.optJSONObject("peerHome");
                if (home == null || home.optString("place").isEmpty())
                    return new String[]{"位置待更新", "轻点回小家"};
                return new String[]{home.optString("name", "对方") + "在" + home.optString("place"),
                        home.optString("floor") + " · 轻点回小家"};
            default:
                throw new AssertionError(card);
        }
    }

    private static String day(Instant instant, LocalDate today) {
        LocalDate date = instant.atZone(ChatView.ANNIVERSARY_ZONE).toLocalDate();
        if (today.equals(date)) return "今天";
        if (today.minusDays(1).equals(date)) return "昨天";
        return (date.getYear() == today.getYear() ? "" : date.getYear() + ".")
                + date.getMonthValue() + "月" + date.getDayOfMonth() + "日";
    }

    private static String token(Context context) {
        return HeartApi.settings(context).getString(HeartApi.TOKEN, "");
    }

    private static String binding(String token) {
        return UUID.nameUUIDFromBytes(token.getBytes(StandardCharsets.UTF_8)).toString();
    }

    private static JSONObject snapshot(Context context) {
        SharedPreferences preferences = HeartApi.settings(context);
        String token = token(context);
        if (token.isEmpty() || !binding(token).equals(preferences.getString(OWNER, ""))) return null;
        try {
            return new JSONObject(preferences.getString(SNAPSHOT, ""));
        } catch (JSONException invalid) {
            return null;
        }
    }

    public static final class RefreshJob extends JobService {
        private JobParameters pending;

        @Override public boolean onStartJob(JobParameters params) {
            if (token(this).isEmpty() || !hasWidgets(this)) return false;
            pending = params;
            refresh(this, false, result -> {
                if (pending != params) return;
                pending = null;
                jobFinished(params, result == Outcome.RETRY);
            });
            return true;
        }

        @Override public boolean onStopJob(JobParameters params) {
            pending = null;
            return true;
        }
    }
}

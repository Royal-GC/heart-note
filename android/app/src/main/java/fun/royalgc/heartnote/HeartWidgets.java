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
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.widget.RemoteViews;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public abstract class HeartWidgets extends AppWidgetProvider {
    static final String ANNIVERSARY = "anniversary", MEALS = "meals", HOME = "home";
    private static final String SNAPSHOT = "widget-snapshot", OWNER = "widget-owner";
    private static final int REFRESH_JOB = 18446;

    private enum Card {
        ANNIVERSARY_CARD(Anniversary.class, ANNIVERSARY, "纪念日", R.drawable.hn_heart, R.drawable.widget_anniversary_bg),
        MEALS_CARD(Meals.class, MEALS, "今日吃饭打卡", R.drawable.hn_photos, R.drawable.widget_meals_bg),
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
    public static final class Meals extends HeartWidgets {
        @Override Card card() { return Card.MEALS_CARD; }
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
        requestRefresh(context);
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

    static void requestRefresh(Context context) {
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
        HeartApi.settings(context).edit().remove(SNAPSHOT).remove(OWNER).apply();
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

    private static void renderAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        JSONObject data = snapshot(context);
        for (Card card : Card.values()) render(context, manager, card.ids(context, manager), card, data);
    }

    private static void render(Context context, AppWidgetManager manager, int[] ids, Card card, JSONObject data) {
        if (ids.length == 0) return;
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.heart_widget);
        view.setImageViewResource(R.id.widget_icon, card.icon);
        view.setTextViewText(R.id.widget_title, card.title);
        view.setInt(R.id.widget_surface, "setBackgroundResource", card.background);
        String[] summary = summary(card, data, LocalDate.now(ChatView.ANNIVERSARY_ZONE));
        view.setTextViewText(R.id.widget_primary, summary[0]);
        view.setTextViewText(R.id.widget_detail, summary[1]);
        Intent open = new Intent(context, MainActivity.class)
                .setData(Uri.parse("heartnote://" + card.route))
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent action = PendingIntent.getActivity(context, 410 + card.ordinal(), open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        view.setOnClickPendingIntent(R.id.widget_surface, action);
        manager.updateAppWidget(ids, view);
    }

    private static String[] summary(Card card, JSONObject data, LocalDate today) {
        if (data == null) return new String[]{"打开同步", "心上铃"};
        switch (card) {
            case ANNIVERSARY_CARD:
                String anniversary = data.optString("anniversary", "");
                try {
                    LocalDate start = LocalDate.parse(anniversary);
                    long days = Math.max(1, 1 + ChronoUnit.DAYS.between(start, today));
                    return new String[]{"第 " + days + " 天", "从 " + anniversary + " 开始"};
                } catch (java.time.DateTimeException invalid) {
                    return new String[]{"一起选个日子", "设置纪念日"};
                }
            case MEALS_CARD:
                if (!today.toString().equals(data.optString("today"))) return new String[]{"新的一天", "打开同步今天的打卡"};
                JSONArray mine = data.optJSONArray("myMeals"), peer = data.optJSONArray("peerMeals");
                return new String[]{"你" + count(mine) + "/3 · TA" + count(peer) + "/3",
                        "你 " + mealNames(mine) + "  ·  TA " + mealNames(peer)};
            case HOME_CARD:
                int notes = data.optInt("unreadNotes");
                boolean kitchen = data.optBoolean("peerCooking");
                if (notes > 0) return new String[]{notes + " 张未读纸条", kitchen ? "厨房也等你接力" : "回小家看看"};
                if (kitchen) return new String[]{"厨房等你接力", "回小家看看"};
                return new String[]{"我们的小家", "回家坐坐"};
            default:
                throw new AssertionError(card);
        }
    }

    private static int count(JSONArray meals) { return meals == null ? 0 : meals.length(); }

    private static String mealNames(JSONArray meals) {
        List<String> recorded = new ArrayList<>();
        for (int i = 0; i < count(meals); i++) recorded.add(meals.optString(i));
        List<String> labels = new ArrayList<>();
        if (recorded.contains("breakfast")) labels.add("早");
        if (recorded.contains("lunch")) labels.add("午");
        if (recorded.contains("dinner")) labels.add("晚");
        return labels.isEmpty() ? "—" : String.join(" ", labels);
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
        private final ExecutorService network = Executors.newSingleThreadExecutor();
        private final Handler main = new Handler(Looper.getMainLooper());
        private JobParameters active;
        private Future<?> work;

        @Override public boolean onStartJob(JobParameters params) {
            String credential = token(this);
            if (credential.isEmpty() || !hasWidgets(this)) return false;
            active = params;
            work = network.submit(() -> {
                JSONObject data = null;
                boolean expired = false;
                try {
                    data = HeartApi.request("/widget", credential, null);
                } catch (HeartApi.ApiException error) {
                    expired = error.status == 401 || error.status == 403;
                } catch (Exception unavailable) {
                    // Keep the last summary until the next available refresh.
                }
                JSONObject result = data;
                boolean clear = expired;
                main.post(() -> {
                    if (active != params) return;
                    active = null;
                    work = null;
                    if (credential.equals(token(this))) {
                        SharedPreferences.Editor edit = HeartApi.settings(this).edit();
                        if (result != null) edit.putString(OWNER, binding(credential)).putString(SNAPSHOT, result.toString()).apply();
                        else if (clear) edit.remove(OWNER).remove(SNAPSHOT).apply();
                        renderAll(this);
                    }
                    jobFinished(params, false);
                });
            });
            return true;
        }

        @Override public boolean onStopJob(JobParameters params) {
            active = null;
            if (work != null) work.cancel(true);
            work = null;
            return true;
        }

        @Override public void onDestroy() {
            active = null;
            network.shutdownNow();
            super.onDestroy();
        }
    }
}

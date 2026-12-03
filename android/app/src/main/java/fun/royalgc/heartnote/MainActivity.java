package fun.royalgc.heartnote;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputFilter;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    static volatile boolean visible;
    private static final int PAPER = 0xFFFFF6F0;
    private static final int INK = 0xFF4B2935;
    private static final int MUTED = 0xFF76525E;
    private static final int WINE = 0xFF942F51;
    private static final int LINE = 0xFFEBCFD0;
    private static final int CARD = 0xFFFFFBF7;
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("MM月dd日 HH:mm")
            .withZone(ZoneId.systemDefault());

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService reads = Executors.newSingleThreadExecutor();
    private final ExecutorService writes = Executors.newSingleThreadExecutor();
    private final TreeMap<Long, JSONObject> history = new TreeMap<>();
    private SharedPreferences prefs;
    private String token = "";
    private String invite = "";
    private long cursor;
    private boolean resumed;
    private boolean paired;
    private boolean busy;
    private boolean loading = true;
    private boolean initialHistory = true;
    private int screenGeneration;
    private String pendingId;
    private String pendingKind;
    private String pendingText;
    private TextView status;
    private TextView inviteLabel;
    private TextView notificationButton;
    private LinearLayout timeline;
    private final Runnable refresh = this::poll;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        prefs = HeartApi.settings(this);
        token = prefs.getString(HeartApi.TOKEN, "");
        BellService.channels(this);
        render();
    }

    @Override protected void onResume() {
        super.onResume();
        visible = true;
        resumed = true;
        if (canNotify() && prefs.getBoolean(HeartApi.BACKGROUND, false) && !token.isEmpty()) startBell();
        poll();
    }

    @Override protected void onPause() {
        visible = false;
        resumed = false;
        screenGeneration++;
        main.removeCallbacks(refresh);
        super.onPause();
    }

    @Override protected void onDestroy() {
        main.removeCallbacksAndMessages(null);
        reads.shutdownNow();
        writes.shutdown();
        super.onDestroy();
    }

    private void render() {
        timeline = null;
        inviteLabel = null;
        notificationButton = null;
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(PAPER);
        scroll.setClipToPadding(false);
        LinearLayout content = column();
        content.setPadding(dp(23), dp(22), dp(23), dp(25));
        scroll.addView(content, new ScrollView.LayoutParams(-1, -2));
        setContentView(scroll);

        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        TextView brand = label("心上铃", 24, INK);
        brand.setTypeface(Typeface.create("serif", Typeface.BOLD));
        top.addView(brand, new LinearLayout.LayoutParams(0, -2, 1));
        TextView state = label(paired ? "●  已配对" : "双人信箱", 13, WINE);
        state.setPadding(dp(11), dp(6), dp(11), dp(6));
        state.setBackground(surface(0xFFFCE7E4, 20, 0));
        top.addView(state);
        add(content, top, 0);

        LinearLayout hero = column();
        hero.setGravity(Gravity.CENTER_HORIZONTAL);
        hero.setPadding(dp(20), dp(paired ? 13 : 21), dp(20), dp(20));
        GradientDrawable gradient = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{0xFFFFE9DE, 0xFFF4CDD1});
        gradient.setCornerRadius(dp(28));
        gradient.setStroke(dp(1), 0xFFF4D1D0);
        hero.setBackground(gradient);
        ImageView illustration = new ImageView(this);
        illustration.setImageResource(R.drawable.icon);
        illustration.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        int size = dp(paired ? 77 : 108);
        hero.addView(illustration, new LinearLayout.LayoutParams(size, size));
        TextView heroTitle = label(paired ? "想你了" : "两个人的信箱", paired ? 34 : 30, INK);
        heroTitle.setGravity(Gravity.CENTER);
        heroTitle.setTypeface(Typeface.create("serif", Typeface.BOLD));
        add(hero, heroTitle, 10);
        TextView heroSub = label(paired ? "想见你的时候，按一下。" : "想念、晚安，还有平常的小事。", 14, MUTED);
        heroSub.setGravity(Gravity.CENTER);
        add(hero, heroSub, 7);
        if (paired) {
            TextView send = button("♥   送一声想你", true, () -> send("miss", ""));
            add(hero, send, 16);
        }
        add(content, hero, 20);

        if (token.isEmpty()) {
            add(content, button("创建双人信箱", true, () -> pair("")), 17);
            add(content, button("输入配对码", false, this::joinDialog), 10);
        } else if (!paired) {
            if (!loading) {
                LinearLayout panel = column();
                panel.setPadding(dp(17), dp(16), dp(17), dp(16));
                panel.setBackground(surface(CARD, 21, LINE));
                add(panel, label("把配对码给对方", 17, INK), 0);
                inviteLabel = label(displayInvite(), 26, WINE);
                inviteLabel.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
                inviteLabel.setTextIsSelectable(true);
                add(panel, inviteLabel, 9);
                if (!invite.isEmpty()) add(panel, button("分享配对码", false, this::share), 11);
                add(content, panel, 16);
            }
        } else {
            LinearLayout row = new LinearLayout(this);
            row.addView(button("抱抱你", false, () -> send("hug", "")), weighted(false));
            row.addView(button("晚安", false, () -> send("goodnight", "")), weighted(true));
            row.addView(button("我到家啦", false, () -> send("home", "")), weighted(true));
            add(content, row, 12);
            add(content, button("＋  写一封短笺", false, this::noteDialog), 10);
        }

        status = label(token.isEmpty() ? "" : (loading ? "正在打开信箱…" : paired ? "" : "等对方完成配对"), 13, MUTED);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        status.setGravity(Gravity.CENTER);
        add(content, status, 8);

        if (paired) {
            add(content, label("来往的信", 20, INK), 14);
            timeline = column();
            timeline.setBackground(surface(CARD, 21, LINE));
            timeline.setPadding(dp(14), dp(6), dp(14), dp(8));
            add(content, timeline, 11);
            notificationButton = button(canNotify() && prefs.getBoolean(HeartApi.BACKGROUND, false)
                    ? "后台提醒已开 · 管理" : "开启后台提醒", false, this::notificationDialog);
            add(content, notificationButton, 15);
            updateTimeline();
        }
    }

    private LinearLayout.LayoutParams weighted(boolean margin) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0, -2, 1);
        if (margin) params.leftMargin = dp(7);
        return params;
    }

    private void poll() {
        if (!resumed || token.isEmpty()) return;
        main.removeCallbacks(refresh);
        int generation = ++screenGeneration;
        String credential = token;
        boolean checkRoom = !paired;
        boolean needSnapshot = initialHistory;
        long after = cursor;
        reads.execute(() -> {
            try {
                JSONObject room = checkRoom ? HeartApi.request("/room", credential, null) : null;
                JSONArray messages = null;
                if (room == null || room.optBoolean("paired")) {
                    String path = needSnapshot ? "/messages" : "/messages?after=" + after;
                    messages = HeartApi.request(path, credential, null).getJSONArray("messages");
                }
                JSONArray result = messages;
                main.post(() -> {
                    if (!current(generation)) return;
                    boolean redraw = loading;
                    loading = false;
                    if (room != null) {
                        boolean joined = room.optBoolean("paired");
                        String code = room.isNull("invite") ? "" : room.optString("invite", "");
                        redraw |= paired != joined || !invite.equals(code);
                        paired = joined;
                        invite = code;
                    }
                    if (redraw) render();
                    if (result != null) {
                        initialHistory = false;
                        for (int i = 0; i < result.length(); i++) {
                            JSONObject message = result.optJSONObject(i);
                            if (message == null) continue;
                            cursor = Math.max(cursor, message.optLong("seq"));
                            append(message);
                        }
                        if (result.length() > 0 || redraw) updateTimeline();
                    }
                    if (paired && status.getText().toString().startsWith("连接")) status.setText("");
                    main.postDelayed(refresh, result != null && result.length() == 100 ? 0 : paired ? 2500 : 4200);
                });
            } catch (Exception error) {
                main.post(() -> {
                    if (!current(generation)) return;
                    status.setText(HeartApi.explain(error, "连接暂时中断，正在重试…"));
                    main.postDelayed(refresh, 5500);
                });
            }
        });
    }

    private boolean current(int generation) {
        return resumed && generation == screenGeneration && !isDestroyed();
    }

    private void pair(String code) {
        if (busy) return;
        busy = true;
        status.setText(code.isEmpty() ? "正在创建…" : "正在配对…");
        writes.execute(() -> {
            try {
                JSONObject body = new JSONObject();
                if (!code.isEmpty()) body.put("invite", code);
                JSONObject response = HeartApi.request(code.isEmpty() ? "/rooms" : "/join", "", body);
                String credential = response.getString("token");
                prefs.edit().putString(HeartApi.TOKEN, credential).remove(HeartApi.NOTIFIED).apply();
                main.post(() -> {
                    if (isDestroyed()) return;
                    busy = false;
                    token = credential;
                    invite = response.optString("invite", "");
                    loading = false;
                    paired = !code.isEmpty();
                    render();
                    poll();
                });
            } catch (Exception error) {
                error(error, "暂时无法配对，请检查网络后再试。");
            }
        });
    }

    private void send(String kind, String text) {
        if (busy) return;
        busy = true;
        if (pendingId == null || !kind.equals(pendingKind) || !text.equals(pendingText)) {
            pendingId = UUID.randomUUID().toString();
            pendingKind = kind;
            pendingText = text;
        }
        String id = pendingId;
        String credential = token;
        status.setText("寄出中…");
        writes.execute(() -> {
            try {
                JSONObject body = new JSONObject().put("id", id).put("kind", kind);
                if (kind.equals("note")) body.put("text", text);
                JSONObject message = HeartApi.request("/messages", credential, body).getJSONObject("message");
                main.post(() -> {
                    if (isDestroyed()) return;
                    busy = false;
                    pendingId = null;
                    append(message);
                    updateTimeline();
                    status.setText("♡  已寄出");
                    poll();
                });
            } catch (Exception error) {
                error(error, "还没确认寄出。用一样的内容再试一次即可。");
            }
        });
    }

    private void error(Exception error, String fallback) {
        main.post(() -> {
            if (isDestroyed()) return;
            busy = false;
            status.setText(HeartApi.explain(error, fallback));
        });
    }

    private void joinDialog() {
        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(18)});
        input.setHint("输入对方给你的配对码");
        editor("加入双人信箱", "配对", input, value -> {
            if (value.isEmpty()) return "请输入配对码";
            pair(value.toUpperCase(Locale.ROOT));
            return null;
        });
    }

    private void noteDialog() {
        if (busy) return;
        EditText input = new EditText(this);
        input.setMinLines(3);
        input.setMaxLines(6);
        input.setGravity(Gravity.TOP | Gravity.START);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(320)});
        input.setHint("写一点只想让对方知道的话…");
        if ("note".equals(pendingKind) && pendingId != null) input.setText(pendingText);
        editor("写一封短笺", "寄出", input, value -> {
            if (value.isEmpty()) return "先写几句话吧";
            if (value.codePointCount(0, value.length()) > 160) return "短笺最多 160 字";
            send("note", value);
            return null;
        });
    }

    private interface EditorAction { String submit(String text); }

    private void editor(String title, String action, EditText input, EditorAction submit) {
        LinearLayout wrapper = column();
        wrapper.setPadding(dp(22), dp(7), dp(22), 0);
        add(wrapper, input, 0);
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle(title).setView(wrapper)
                .setNegativeButton("取消", null).setPositiveButton(action, null).create();
        dialog.setOnShowListener(unused -> dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(view -> {
            String error = submit.submit(input.getText().toString().trim());
            if (error == null) dialog.dismiss();
            else input.setError(error);
        }));
        dialog.show();
        input.requestFocus();
        if (dialog.getWindow() != null) dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
    }

    private void share() {
        if (invite.isEmpty()) return;
        String message = "来心上铃和我配对吧。配对码：" + displayInvite() + "\n在心上铃 App 里输入配对码。";
        Intent share = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, message);
        startActivity(Intent.createChooser(share, "分享配对码"));
    }

    private String displayInvite() {
        return invite.replaceFirst("^([A-Z0-9]{5})([A-Z0-9]{5})$", "$1-$2");
    }

    private void append(JSONObject message) {
        long seq = message.optLong("seq");
        if (seq > 0) history.put(seq, message);
        while (history.size() > 100) history.pollFirstEntry();
    }

    private void updateTimeline() {
        if (timeline == null) return;
        timeline.removeAllViews();
        if (history.isEmpty()) {
            TextView empty = label("第一封信，等你们来写。", 14, MUTED);
            empty.setPadding(0, dp(13), 0, dp(14));
            add(timeline, empty, 0);
            return;
        }
        for (JSONObject message : history.descendingMap().values()) {
            boolean mine = message.optBoolean("mine");
            LinearLayout entry = column();
            entry.setPadding(dp(11), dp(9), dp(11), dp(10));
            entry.setBackground(surface(mine ? 0xFFF8ECE7 : 0xFFF8E4E7, 13, 0));
            String time = messageDate(message);
            TextView meta = label((mine ? "我寄的" : "对方寄来的") + (time.isEmpty() ? "" : "  ·  " + time), 12, MUTED);
            add(entry, meta, 0);
            TextView body = label(HeartApi.caption(message), 16, INK);
            body.setTextIsSelectable(true);
            add(entry, body, 4);
            add(timeline, entry, 6);
        }
    }

    private static String messageDate(JSONObject message) {
        try {
            Object at = message.opt("at");
            return DATE.format(at instanceof Number ? Instant.ofEpochMilli(((Number) at).longValue()) : Instant.parse(String.valueOf(at)));
        } catch (RuntimeException invalid) {
            return "";
        }
    }

    private boolean canNotify() {
        return (Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)
                && getSystemService(android.app.NotificationManager.class).areNotificationsEnabled();
    }

    private void notificationDialog() {
        if (prefs.getBoolean(HeartApi.BACKGROUND, false) && canNotify()) {
            new AlertDialog.Builder(this).setTitle("后台提醒已开启")
                    .setMessage("通知栏会显示收信状态，即使回到桌面也能收到提醒。")
                    .setNegativeButton("继续开启", null).setPositiveButton("关闭提醒", (dialog, which) -> {
                        prefs.edit().putBoolean(HeartApi.BACKGROUND, false).apply();
                        stopService(new Intent(this, BellService.class));
                        notificationButton.setText("开启后台提醒");
                    }).show();
            return;
        }
        new AlertDialog.Builder(this).setTitle("开启后台提醒？")
                .setMessage("对方寄来消息时，手机会提醒你。开启后通知栏会常驻一条收信状态，可随时回来关闭。")
                .setNegativeButton("稍后", null).setPositiveButton("开启", (dialog, which) -> {
                    if (canNotify()) enableBell();
                    else if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 22);
                    } else {
                        Intent settings = new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                                .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName());
                        startActivity(settings);
                    }
                }).show();
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(request, permissions, results);
        if (request == 22 && canNotify()) enableBell();
    }

    private void enableBell() {
        SharedPreferences.Editor editor = prefs.edit().putBoolean(HeartApi.BACKGROUND, true);
        if (!initialHistory) editor.putLong(HeartApi.NOTIFIED, cursor);
        editor.apply();
        startBell();
    }

    private void startBell() {
        try {
            startForegroundService(new Intent(this, BellService.class));
            if (notificationButton != null) notificationButton.setText("后台提醒已开 · 管理");
        } catch (RuntimeException unavailable) {
            prefs.edit().putBoolean(HeartApi.BACKGROUND, false).apply();
            Toast.makeText(this, "手机暂时无法开启后台提醒", Toast.LENGTH_SHORT).show();
        }
    }

    private int dp(int amount) { return Math.round(amount * getResources().getDisplayMetrics().density); }

    private LinearLayout column() {
        LinearLayout group = new LinearLayout(this);
        group.setOrientation(LinearLayout.VERTICAL);
        return group;
    }

    private TextView label(String text, int size, int color) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextColor(color);
        view.setTextSize(size);
        view.setLineSpacing(dp(2), 1);
        return view;
    }

    private TextView button(String text, boolean primary, Runnable action) {
        TextView view = label(text, primary ? 17 : 14, primary ? Color.WHITE : WINE);
        view.setGravity(Gravity.CENTER);
        view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        view.setPadding(dp(8), dp(9), dp(8), dp(9));
        view.setMinHeight(dp(primary ? 51 : 45));
        view.setBackground(new RippleDrawable(ColorStateList.valueOf(primary ? 0x39FFFFFF : 0x25AC4262),
                surface(primary ? WINE : CARD, primary ? 17 : 14, primary ? 0 : LINE), null));
        view.setOnClickListener(clicked -> action.run());
        view.setFocusable(true);
        view.setAccessibilityDelegate(new View.AccessibilityDelegate() {
            @Override public void onInitializeAccessibilityNodeInfo(View host, android.view.accessibility.AccessibilityNodeInfo info) {
                super.onInitializeAccessibilityNodeInfo(host, info);
                info.setClassName(android.widget.Button.class.getName());
            }
        });
        return view;
    }

    private GradientDrawable surface(int color, int radius, int border) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(radius));
        if (border != 0) drawable.setStroke(dp(1), border);
        return drawable;
    }

    private void add(LinearLayout parent, View child, int top) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.topMargin = dp(top);
        parent.addView(child, params);
    }
}

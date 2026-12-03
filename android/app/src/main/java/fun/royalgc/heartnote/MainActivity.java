package fun.royalgc.heartnote;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DatePickerDialog;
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
import android.os.SystemClock;
import android.text.InputFilter;
import android.text.InputType;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.time.LocalDate;
import java.util.Locale;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public final class MainActivity extends Activity implements ChatView.Actions {
    static volatile boolean visible;
    private static final int PAPER = 0xFFFFF6F0;
    private static final int INK = 0xFF4B2935;
    private static final int MUTED = 0xFF76525E;
    private static final int WINE = 0xFF942F51;
    private static final int LINE = 0xFFEBCFD0;
    private static final int CARD = 0xFFFFFBF7;
    private static final String DRAFT = "chat-draft";
    private static final String DRAFT_QUOTE = "chat-draft-quote";

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService reads = Executors.newSingleThreadExecutor();
    private final ExecutorService writes = Executors.newSingleThreadExecutor();
    private final ExecutorService pages = Executors.newSingleThreadExecutor();
    private final ExecutorService states = Executors.newSingleThreadExecutor();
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
    private long pendingReply;
    private ChatView chat;
    private JSONObject quote;
    private String draft = "";
    private boolean moreHistory;
    private boolean loadingOlder;
    private boolean sending;
    private long roomVersion = -1;
    private long peerRead;
    private boolean peerTyping;
    private LocalDate anniversary;
    private long readSaved;
    private long nextRead;
    private boolean savingRead;
    private boolean readQueued;
    private boolean typingSent;
    private long lastTyping;
    private long lastEdit;
    private final Runnable submitRead = this::saveRead;
    private final Runnable stopTyping = this::stopTypingNow;
    private final Runnable sendTyping = this::updateTyping;
    private final Runnable refresh = this::poll;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        prefs = HeartApi.settings(this);
        token = prefs.getString(HeartApi.TOKEN, "");
        draft = prefs.getString(DRAFT, "");
        try {
            quote = new JSONObject(prefs.getString(DRAFT_QUOTE, ""));
        } catch (JSONException empty) {
            quote = null;
        }
        BellService.channels(this);
        render();
    }

    @Override protected void onResume() {
        super.onResume();
        visible = true;
        resumed = true;
        if (canNotify() && prefs.getBoolean(HeartApi.BACKGROUND, false) && !token.isEmpty()) startBell();
        poll();
        if (chat != null) chat.queueRead();
    }

    @Override protected void onPause() {
        visible = false;
        resumed = false;
        screenGeneration++;
        main.removeCallbacks(refresh);
        stopTypingNow();
        super.onPause();
    }

    @Override protected void onDestroy() {
        main.removeCallbacksAndMessages(null);
        reads.shutdownNow();
        pages.shutdownNow();
        states.shutdown();
        writes.shutdown();
        super.onDestroy();
    }

    private void render() {
        if (paired) {
            if (chat == null) {
                chat = new ChatView(this, this, draft, quote);
                setContentView(chat);
                showState();
                renderMessages(true, false);
            }
            return;
        }
        chat = null;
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
        TextView state = label("双人信箱", 13, WINE);
        state.setPadding(dp(11), dp(6), dp(11), dp(6));
        state.setBackground(surface(0xFFFCE7E4, 20, 0));
        top.addView(state);
        add(content, top, 0);

        LinearLayout hero = column();
        hero.setGravity(Gravity.CENTER_HORIZONTAL);
        hero.setPadding(dp(20), dp(21), dp(20), dp(20));
        GradientDrawable gradient = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{0xFFFFE9DE, 0xFFF4CDD1});
        gradient.setCornerRadius(dp(28));
        gradient.setStroke(dp(1), 0xFFF4D1D0);
        hero.setBackground(gradient);
        ImageView illustration = new ImageView(this);
        illustration.setImageResource(R.drawable.icon);
        illustration.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        hero.addView(illustration, new LinearLayout.LayoutParams(dp(108), dp(108)));
        TextView title = label("两个人的信箱", 30, INK);
        title.setGravity(Gravity.CENTER);
        title.setTypeface(Typeface.create("serif", Typeface.BOLD));
        add(hero, title, 10);
        TextView description = label("想念、晚安，还有平常的小事。", 14, MUTED);
        description.setGravity(Gravity.CENTER);
        add(hero, description, 7);
        add(content, hero, 20);

        if (token.isEmpty()) {
            add(content, button("创建双人信箱", true, () -> pair("")), 17);
            add(content, button("输入配对码", false, this::joinDialog), 10);
        } else if (!invite.isEmpty()) {
            LinearLayout panel = column();
            panel.setPadding(dp(17), dp(16), dp(17), dp(16));
            panel.setBackground(surface(CARD, 21, LINE));
            add(panel, label("把配对码给对方", 17, INK), 0);
            TextView code = label(displayInvite(), 26, WINE);
            code.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
            code.setTextIsSelectable(true);
            add(panel, code, 9);
            add(panel, button("分享配对码", false, this::share), 11);
            add(content, panel, 16);
        }

        status = label(token.isEmpty() ? "" : loading ? "正在打开信箱…" : "等对方完成配对", 13, MUTED);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        status.setGravity(Gravity.CENTER);
        add(content, status, 8);
    }

    private void poll() {
        if (!resumed || token.isEmpty()) return;
        main.removeCallbacks(refresh);
        int generation = ++screenGeneration;
        String credential = token;
        boolean checkRoom = !paired;
        boolean needSnapshot = initialHistory;
        long after = cursor;
        long version = roomVersion;
        reads.execute(() -> {
            try {
                JSONObject room = checkRoom ? HeartApi.request("/room", credential, null) : null;
                boolean open = room == null || room.optBoolean("paired");
                String path = needSnapshot ? "/messages" : "/messages?after=" + after + "&wait=5"
                        + (version >= 0 ? "&state=" + version : "");
                JSONObject page = open ? HeartApi.request(path, credential, null) : null;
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
                    if (page != null) {
                        JSONArray items = page.optJSONArray("messages");
                        boolean changed = merge(items, true);
                        boolean firstPage = initialHistory;
                        if (firstPage) moreHistory = page.optBoolean("hasOlder", items != null && items.length() == 100);
                        initialHistory = false;
                        boolean stateChanged = applyState(page.optJSONObject("state"));
                        if (changed || firstPage || stateChanged) renderMessages(firstPage, changed);
                        showState();
                        if (nextRead > readSaved) scheduleRead();
                    }
                    main.postDelayed(refresh, paired ? (needSnapshot || version >= 0 ? 10 : 700) : 4000);
                });
            } catch (Exception error) {
                main.post(() -> {
                    if (!current(generation)) return;
                    if (unauthorized(error)) {
                        expireSession();
                        return;
                    }
                    if (chat == null) status.setText("连接暂时中断，正在重试…");
                    else chat.showConnection("正在重连…", false);
                    main.postDelayed(refresh, 4200);
                });
            }
        });
    }

    private boolean merge(JSONArray items, boolean advance) {
        if (items == null) return false;
        boolean changed = false;
        for (int i = 0; i < items.length(); i++) {
            JSONObject message = items.optJSONObject(i);
            if (message == null) continue;
            long seq = message.optLong("seq");
            if (seq <= 0) continue;
            changed |= history.put(seq, message) == null;
            if (advance) cursor = Math.max(cursor, seq);
        }
        return changed;
    }

    private void renderMessages(boolean bottom, boolean added) {
        if (chat != null) chat.renderMessages(history.values(), moreHistory, !initialHistory, bottom, added, peerRead);
    }

    private boolean applyState(JSONObject state) {
        if (state == null || state.optLong("version") < roomVersion) return false;
        roomVersion = state.optLong("version");
        long updatedRead = state.optLong("peerRead");
        boolean readChanged = peerRead != updatedRead;
        peerRead = updatedRead;
        peerTyping = state.optBoolean("peerTyping");
        String date = state.isNull("anniversary") ? "" : state.optString("anniversary");
        anniversary = date.isEmpty() ? null : LocalDate.parse(date);
        return readChanged;
    }

    private void showState() {
        if (chat == null) return;
        chat.showConnection("已配对", peerTyping);
        chat.showAnniversary(anniversary);
    }

    private static boolean unauthorized(Exception error) {
        return error instanceof HeartApi.ApiException && ((HeartApi.ApiException) error).status == 401;
    }

    private void expireSession() {
        stopTypingNow();
        stopService(new Intent(this, BellService.class));
        prefs.edit().remove(HeartApi.TOKEN).remove(HeartApi.NOTIFIED).remove(DRAFT).remove(DRAFT_QUOTE).apply();
        token = "";
        invite = "";
        draft = "";
        quote = null;
        pendingId = null;
        paired = false;
        loading = true;
        initialHistory = true;
        moreHistory = false;
        cursor = 0;
        roomVersion = -1;
        peerRead = 0;
        peerTyping = false;
        anniversary = null;
        nextRead = 0;
        readSaved = 0;
        history.clear();
        render();
        status.setText("信箱凭证已失效，请重新配对。");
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

    @Override public void send(String kind) {
        if (chat == null || sending) return;
        boolean note = "note".equals(kind);
        String text = note ? chat.draft().trim() : "";
        long replyTo = note && quote != null ? quote.optLong("seq") : 0;
        if (note && text.isEmpty()) return;
        if (text.codePointCount(0, text.length()) > 1000) {
            chat.showFeedback("每条消息最多写 1000 个字");
            return;
        }
        if (pendingId == null || !kind.equals(pendingKind) || !text.equals(pendingText) || pendingReply != replyTo) {
            pendingId = UUID.randomUUID().toString();
            pendingKind = kind;
            pendingText = text;
            pendingReply = replyTo;
        }
        sending = true;
        chat.setSending(true);
        chat.showFeedback("发送中…");
        String id = pendingId;
        String credential = token;
        writes.execute(() -> {
            try {
                JSONObject body = new JSONObject().put("id", id).put("kind", kind);
                if (note) body.put("text", text);
                if (replyTo > 0) body.put("replyTo", replyTo);
                JSONObject message = HeartApi.request("/messages", credential, body).getJSONObject("message");
                main.post(() -> {
                    sending = false;
                    if (!activeSession(credential)) return;
                    pendingId = null;
                    if (note) {
                        if (chat.draft().trim().equals(text)) {
                            chat.clearDraft();
                            draft = "";
                            stopTypingNow();
                        }
                        if (quote != null && quote.optLong("seq") == replyTo) clearQuote();
                        persistDraft();
                    }
                    history.put(message.optLong("seq"), message);
                    chat.setSending(false);
                    chat.showFeedback("");
                    chat.performHapticFeedback("miss".equals(kind) ? HapticFeedbackConstants.LONG_PRESS : HapticFeedbackConstants.CLOCK_TICK);
                    renderMessages(true, true);
                });
            } catch (Exception error) {
                main.post(() -> {
                    sending = false;
                    if (!activeSession(credential)) return;
                    if (unauthorized(error)) {
                        expireSession();
                        return;
                    }
                    chat.setSending(false);
                    chat.showFeedback(HeartApi.explain(error, "发送未确认，保留内容再试一次"));
                });
            }
        });
    }

    private boolean activeSession(String credential) {
        return !isDestroyed() && chat != null && credential.equals(token);
    }

    @Override public void loadOlder() {
        if (loadingOlder || !moreHistory || history.isEmpty()) return;
        loadingOlder = true;
        chat.setOlderLoading(true);
        long first = history.firstKey();
        String credential = token;
        pages.execute(() -> {
            try {
                JSONObject page = HeartApi.request("/messages?before=" + first, credential, null);
                main.post(() -> {
                    loadingOlder = false;
                    if (!activeSession(credential)) return;
                    chat.setOlderLoading(false);
                    JSONArray items = page.optJSONArray("messages");
                    merge(items, false);
                    moreHistory = page.optBoolean("hasOlder", items != null && items.length() == 100);
                    applyState(page.optJSONObject("state"));
                    showState();
                    renderMessages(false, false);
                });
            } catch (Exception error) {
                main.post(() -> {
                    loadingOlder = false;
                    if (!activeSession(credential)) return;
                    chat.setOlderLoading(false);
                    chat.showFeedback("暂时读不到更早的消息，点一下再试");
                });
            }
        });
    }

    @Override public void showMenu(View anchor) {
        String status = canNotify() && prefs.getBoolean(HeartApi.BACKGROUND, false) ? "管理后台提醒" : "开启后台提醒";
        android.widget.PopupMenu menu = new android.widget.PopupMenu(this, anchor);
        menu.getMenu().add(status);
        menu.setOnMenuItemClickListener(item -> {
            notificationDialog();
            return true;
        });
        menu.show();
    }

    @Override public void editAnniversary() {
        LocalDate today = LocalDate.now(ChatView.ANNIVERSARY_ZONE);
        LocalDate initial = anniversary == null ? today : anniversary;
        DatePickerDialog dialog = new DatePickerDialog(this, (picker, year, month, day) -> {
            LocalDate selected = LocalDate.of(year, month + 1, day);
            if (selected.isAfter(today)) {
                chat.showFeedback("纪念日不能晚于今天");
                return;
            }
            sendStateNow(json("anniversary", selected.toString()), true);
        }, initial.getYear(), initial.getMonthValue() - 1, initial.getDayOfMonth());
        dialog.setTitle("我们的纪念日");
        dialog.getDatePicker().setMaxDate(today.atStartOfDay(java.time.ZoneId.systemDefault()).plusDays(1).toInstant().toEpochMilli() - 1);
        dialog.show();
    }

    @Override public void quote(JSONObject message) {
        quote = message;
        chat.showReply(quote);
        persistDraft();
    }

    @Override public void clearQuote() {
        quote = null;
        chat.showReply(null);
        persistDraft();
    }

    @Override public void draftChanged(String value) {
        draft = value;
        persistDraft();
        if (draft.trim().isEmpty()) stopTypingNow();
        else if (resumed) {
            lastEdit = SystemClock.uptimeMillis();
            main.removeCallbacks(stopTyping);
            main.postDelayed(stopTyping, 3500);
            updateTyping();
        }
    }

    @Override public void editorFocusChanged(boolean focused) {
        if (!focused) stopTypingNow();
    }

    private void persistDraft() {
        SharedPreferences.Editor editor = prefs.edit().putString(DRAFT, draft);
        if (quote == null) editor.remove(DRAFT_QUOTE);
        else editor.putString(DRAFT_QUOTE, quote.toString());
        editor.apply();
    }

    private void updateTyping() {
        main.removeCallbacks(sendTyping);
        long now = SystemClock.uptimeMillis();
        if (!resumed || chat == null || draft.trim().isEmpty() || now - lastEdit > 2300) return;
        long remaining = 2000 - (now - lastTyping);
        if (typingSent && remaining > 0) {
            main.postDelayed(sendTyping, remaining);
            return;
        }
        typingSent = true;
        lastTyping = now;
        sendStateNow(json("typing", true), false);
    }

    private void stopTypingNow() {
        main.removeCallbacks(stopTyping);
        main.removeCallbacks(sendTyping);
        if (!typingSent) return;
        typingSent = false;
        sendStateNow(json("typing", false), false);
    }

    @Override public void read(long seq) {
        nextRead = Math.max(nextRead, seq);
        scheduleRead();
    }

    private void scheduleRead() {
        if (!resumed || savingRead || nextRead <= readSaved || readQueued) return;
        readQueued = true;
        main.postDelayed(submitRead, 200);
    }

    private void saveRead() {
        readQueued = false;
        if (!resumed || savingRead || nextRead <= readSaved || chat == null) return;
        String credential = token;
        long seq = nextRead;
        savingRead = true;
        states.execute(() -> {
            try {
                JSONObject state = HeartApi.request("/state", credential, json("read", seq));
                main.post(() -> {
                    savingRead = false;
                    if (!activeSession(credential)) return;
                    readSaved = Math.max(readSaved, seq);
                    receiveState(state);
                    scheduleRead();
                });
            } catch (Exception error) {
                main.post(() -> savingRead = false);
            }
        });
    }

    private void sendStateNow(JSONObject body, boolean showFailure) {
        String credential = token;
        if (credential.isEmpty()) return;
        states.execute(() -> {
            try {
                JSONObject state = HeartApi.request("/state", credential, body);
                main.post(() -> {
                    if (activeSession(credential)) receiveState(state);
                });
            } catch (Exception error) {
                if (showFailure) main.post(() -> {
                    if (activeSession(credential)) chat.showFeedback("纪念日暂时保存不了");
                });
            }
        });
    }

    private void receiveState(JSONObject state) {
        if (applyState(state)) renderMessages(false, false);
        showState();
    }

    private static JSONObject json(String key, Object value) {
        try {
            return new JSONObject().put(key, value);
        } catch (JSONException invalid) {
            throw new IllegalArgumentException(invalid);
        }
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

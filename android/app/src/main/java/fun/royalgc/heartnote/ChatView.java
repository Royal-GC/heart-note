package fun.royalgc.heartnote;

import static fun.royalgc.heartnote.HeartStyle.BLUSH;
import static fun.royalgc.heartnote.HeartStyle.CARD;
import static fun.royalgc.heartnote.HeartStyle.INK;
import static fun.royalgc.heartnote.HeartStyle.LAVENDER;
import static fun.royalgc.heartnote.HeartStyle.LINE;
import static fun.royalgc.heartnote.HeartStyle.MUTED;
import static fun.royalgc.heartnote.HeartStyle.PAPER;
import static fun.royalgc.heartnote.HeartStyle.WINE;
import static fun.royalgc.heartnote.HeartStyle.WINE_INK;

import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.drawable.Drawable;
import android.graphics.Color;
import android.graphics.Bitmap;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.text.Editable;
import android.text.InputFilter;
import android.text.InputType;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.AbsListView;
import android.widget.BaseAdapter;
import android.widget.Chronometer;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Locale;
import java.util.function.Consumer;
import org.json.JSONObject;

final class ChatView extends LinearLayout {
    interface Actions {
        void send(String kind);
        void sendQuickNote(String text);
        void loadOlder();
        void messageMenu(JSONObject message);
        void choosePhoto();
        void startVoiceHold();
        void finishVoiceHold(boolean keep);
        void discardVoice();
        void sendDraftVoice();
        void previewVoice();
        void playVoice(JSONObject message);
        void openPhoto(JSONObject message);
        void thumbnail(JSONObject photo, Consumer<Bitmap> receive);
        void clearQuote();
        void draftChanged(String text);
        void editorFocusChanged(boolean focused);
        void read(long seq);
    }

    static final ZoneId ANNIVERSARY_ZONE = ZoneId.of("Asia/Shanghai");
    private static final ZoneId DISPLAY_ZONE = ZoneId.systemDefault();
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm", Locale.SIMPLIFIED_CHINESE);
    private static final DateTimeFormatter SHORT_DATE = DateTimeFormatter.ofPattern("M月d日", Locale.SIMPLIFIED_CHINESE);
    private static final DateTimeFormatter LONG_DATE = DateTimeFormatter.ofPattern("yyyy年M月d日", Locale.SIMPLIFIED_CHINESE);
    private static final int SHORTCUT_INK = 0xFF693C70;
    private static final int SHORTCUT_BORDER = 0xFFD9BDD9;
    private static final int VOICE_PRESSED = 0xFFF2D5DF;
    private static final int VOICE_CANCEL = 0xFFA6404A;

    private final HeartStyle style;
    private final Actions actions;
    private final ChatAdapter adapter = new ChatAdapter();
    private final ConversationList list;
    private final TextView empty;
    private final TextView jump;
    private final TextView connection;
    private final FrameLayout conversation;
    private final ImageView wallpaper;
    private final LinearLayout replyBar;
    private final TextView replyLabel;
    private final TextView feedback;
    private final EditText editor;
    private final TextView sendButton;
    private static final String[] SHORTCUTS = {"想你了", "在干嘛", "工作中", "晚安啦"};
    private static final int[] SHORTCUT_ICONS = {R.drawable.hn_heart, R.drawable.hn_chat,
            R.drawable.quick_work, R.drawable.quick_moon};
    private final TextView[] quickButtons = new TextView[SHORTCUTS.length];
    private final boolean[] delivered = new boolean[SHORTCUTS.length];
    private int pendingShortcut = -1;
    private final LinearLayout compose;
    private final LinearLayout voiceCompose;
    private final TextView holdToTalk;
    private final Chronometer voiceClock;
    private final LinearLayout studio;
    private final TextView listen;
    private final TextView sendVoiceButton;
    private boolean voiceMode;
    private boolean recording;
    private boolean reviewingVoice;
    private boolean holdCancelled;
    private float voiceDownY;
    private final Runnable startVoicePress = this::beginVoicePress;
    private final Runnable readVisible = this::readVisibleRows;
    private boolean programmaticEdit;
    private boolean sending;
    private long peerRead;
    private int chatFont = 18;
    private int spacing = 5;
    private int wallpaperText = MUTED;
    private long playingVoice;

    ChatView(Context context, Actions actions, String draft, JSONObject reply) {
        super(context);
        this.actions = actions;
        style = new HeartStyle(context);
        setOrientation(VERTICAL);
        setBackgroundColor(PAPER);
        setFocusableInTouchMode(true);

        LinearLayout header = new LinearLayout(context);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(14), dp(4), dp(14), dp(4));
        header.setBackgroundColor(CARD);
        for (int index = 0; index < quickButtons.length; index++) {
            int slot = index;
            quickButtons[index] = quickButton(SHORTCUTS[index], SHORTCUT_ICONS[index], () -> {
                if (slot == 0) actions.send("miss");
                else actions.sendQuickNote(SHORTCUTS[slot]);
            });
            LayoutParams actionLayout = new LayoutParams(0, -2, 1);
            actionLayout.leftMargin = index == 0 ? 0 : dp(6);
            header.addView(quickButtons[index], actionLayout);
        }
        addView(header, new LayoutParams(-1, -2));
        View headerDivider = new View(context);
        headerDivider.setBackgroundColor(LINE);
        addView(headerDivider, new LayoutParams(-1, dp(1)));

        conversation = new FrameLayout(context);
        wallpaper = new ImageView(context);
        wallpaper.setScaleType(ImageView.ScaleType.CENTER_CROP);
        wallpaper.setAlpha(0.37f);
        wallpaper.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        conversation.addView(wallpaper, new FrameLayout.LayoutParams(-1, -1));
        list = new ConversationList(context);
        list.setAdapter(adapter);
        list.setStackFromBottom(true);
        list.setDivider(null);
        list.setDividerHeight(0);
        list.setPadding(dp(16), dp(5), dp(16), dp(7));
        list.setClipToPadding(false);
        list.setOverScrollMode(OVER_SCROLL_IF_CONTENT_SCROLLS);
        list.setSelector(android.R.color.transparent);
        list.setVerticalScrollBarEnabled(false);
        GestureDetector blankTap = new GestureDetector(context, new GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onDown(MotionEvent event) { return true; }

            @Override public boolean onSingleTapUp(MotionEvent event) {
                if (editorFocused() && list.pointToPosition((int) event.getX(), (int) event.getY()) == ListView.INVALID_POSITION) {
                    dismissKeyboard();
                }
                return false;
            }
        });
        list.setOnTouchListener((view, event) -> {
            blankTap.onTouchEvent(event);
            return false;
        });
        list.setOnItemClickListener((parent, view, position, id) -> {
            if (editorFocused()) dismissKeyboard();
            if (id == ChatAdapter.OLDER_ID && !adapter.loadingOlder) actions.loadOlder();
            JSONObject message = adapter.messageAt(position);
            if (message != null && "photo".equals(message.optString("kind"))) actions.openPhoto(message);
            if (message != null && "voice".equals(message.optString("kind"))) actions.playVoice(message);
        });
        list.setOnItemLongClickListener((parent, view, position, id) -> {
            JSONObject message = adapter.messageAt(position);
            if (message == null || "retracted".equals(message.optString("kind"))) return false;
            actions.messageMenu(message);
            return true;
        });
        conversation.addView(list, new FrameLayout.LayoutParams(-1, -1));
        empty = style.label("正在同步对话…", 14, MUTED);
        empty.setPadding(dp(24), dp(10), dp(24), dp(10));
        empty.setGravity(Gravity.CENTER);
        empty.setOnClickListener(view -> dismissKeyboard());
        conversation.addView(empty, new FrameLayout.LayoutParams(-1, -1, Gravity.CENTER));
        jump = style.button("↓  回到最新", false, this::goLatest);
        jump.setVisibility(GONE);
        FrameLayout.LayoutParams jumpLayout = new FrameLayout.LayoutParams(-2, -2, Gravity.START | Gravity.BOTTOM);
        jumpLayout.setMarginStart(dp(12));
        jumpLayout.bottomMargin = dp(8);
        conversation.addView(jump, jumpLayout);
        connection = style.label("", 12, MUTED);
        connection.setGravity(Gravity.CENTER);
        connection.setSingleLine(true);
        connection.setPadding(dp(10), dp(4), dp(10), dp(4));
        connection.setBackground(style.surface(CARD, 14, 0));
        connection.setAccessibilityLiveRegion(ACCESSIBILITY_LIVE_REGION_POLITE);
        connection.setVisibility(GONE);
        FrameLayout.LayoutParams statusLayout = new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        statusLayout.topMargin = dp(4);
        conversation.addView(connection, statusLayout);
        addView(conversation, new LayoutParams(-1, 0, 1));

        View divider = new View(context);
        divider.setBackgroundColor(LINE);
        addView(divider, new LayoutParams(-1, dp(1)));

        LinearLayout controls = style.column();
        controls.setPadding(dp(14), dp(7), dp(14), dp(7));
        controls.setBackgroundColor(CARD);

        replyBar = new LinearLayout(context);
        replyBar.setGravity(Gravity.CENTER_VERTICAL);
        replyBar.setPadding(dp(11), 0, 0, 0);
        replyBar.setBackground(style.surface(0xFFF7E4E5, 13, 0));
        replyLabel = style.label("", 13, WINE_INK);
        replyLabel.setMaxLines(2);
        replyLabel.setEllipsize(TextUtils.TruncateAt.END);
        replyBar.addView(replyLabel, new LayoutParams(0, -2, 1));
        TextView cancel = style.button("×", false, actions::clearQuote);
        cancel.setTextSize(19);
        cancel.setContentDescription("取消引用");
        replyBar.addView(cancel, new LayoutParams(dp(48), -2));
        style.add(controls, replyBar, 4);
        showReply(reply);

        studio = new LinearLayout(context);
        studio.setGravity(Gravity.CENTER_VERTICAL);
        studio.setPadding(dp(8), dp(4), dp(6), dp(4));
        studio.setBackground(style.surface(BLUSH, 15, 0));
        listen = style.button("试听", false, actions::previewVoice);
        studio.addView(listen, new LayoutParams(0, -2, 1));
        studio.addView(style.button("丢弃", false, actions::discardVoice));
        sendVoiceButton = style.button("发送语音", true, actions::sendDraftVoice);
        studio.addView(sendVoiceButton);
        studio.setVisibility(GONE);
        controls.addView(studio);

        voiceCompose = new LinearLayout(context);
        voiceCompose.setGravity(Gravity.CENTER_VERTICAL);
        ImageButton keyboard = style.iconButton(R.drawable.hn_keyboard_down, "切换到键盘", this::showTextComposer);
        voiceCompose.addView(keyboard, new LayoutParams(dp(44), dp(44)));
        holdToTalk = style.button("按住说话", false, () -> showFeedback("按住录音，上滑取消"));
        holdToTalk.setMinHeight(dp(44));
        holdToTalk.setOnLongClickListener(view -> {
            holdCancelled = false;
            if (recording) actions.finishVoiceHold(true); else actions.startVoiceHold();
            return true;
        });
        holdToTalk.setOnTouchListener(this::handleVoicePress);
        LayoutParams holdLayout = new LayoutParams(0, -2, 1);
        holdLayout.leftMargin = dp(6);
        voiceCompose.addView(holdToTalk, holdLayout);
        voiceClock = new Chronometer(context);
        voiceClock.setTextColor(WINE_INK);
        voiceClock.setGravity(Gravity.CENTER);
        voiceClock.setVisibility(GONE);
        voiceCompose.addView(voiceClock, new LayoutParams(dp(53), dp(44)));
        voiceCompose.setVisibility(GONE);
        style.add(controls, voiceCompose, 5);

        compose = new LinearLayout(context);
        compose.setGravity(Gravity.CENTER_VERTICAL);
        ImageButton photo = style.iconButton(R.drawable.hn_photos, "发送照片", () -> {
            dismissKeyboard();
            actions.choosePhoto();
        });
        compose.addView(photo, new LayoutParams(dp(44), dp(44)));
        ImageButton record = style.iconButton(R.drawable.hn_mic, "录制语音", () -> {
            dismissKeyboard();
            voiceMode = true;
            updateComposerMode();
        });
        compose.addView(record, new LayoutParams(dp(44), dp(44)));
        editor = new EditText(context);
        editor.setTextColor(INK);
        editor.setHintTextColor(MUTED);
        editor.setTextSize(15);
        editor.setGravity(Gravity.TOP | Gravity.START);
        editor.setHint("说点什么…");
        editor.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        editor.setImeOptions(EditorInfo.IME_ACTION_NONE | EditorInfo.IME_FLAG_NO_ENTER_ACTION);
        editor.setMinHeight(dp(44));
        editor.setMaxLines(4);
        editor.setHorizontallyScrolling(false);
        editor.setPadding(dp(11), dp(11), dp(9), dp(10));
        editor.setBackground(style.surface(PAPER, 15, LINE));
        editor.setFilters(new InputFilter[]{(source, start, end, dest, dstart, dend) -> {
            int retained = Character.codePointCount(dest, 0, dstart) + Character.codePointCount(dest, dend, dest.length());
            int available = 1000 - retained;
            if (Character.codePointCount(source, start, end) <= available) return null;
            return available <= 0 ? "" : source.subSequence(start, Character.offsetByCodePoints(source, start, available));
        }});
        LayoutParams editLayout = new LayoutParams(0, -2, 1);
        editLayout.setMargins(dp(6), 0, dp(6), 0);
        compose.addView(editor, editLayout);
        sendButton = style.button("发送", true, () -> actions.send("note"));
        sendButton.setMinHeight(dp(44));
        compose.addView(sendButton, new LayoutParams(dp(59), -2));
        style.add(controls, compose, 5);
        feedback = style.label("", 12, WINE_INK);
        feedback.setAccessibilityLiveRegion(ACCESSIBILITY_LIVE_REGION_POLITE);
        feedback.setVisibility(GONE);
        style.add(controls, feedback, 3);
        addView(controls);

        editor.setOnFocusChangeListener((view, focused) -> actions.editorFocusChanged(focused));
        editor.setText(draft);
        editor.setSelection(editor.length());
        editor.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) {
                refreshSendButton();
                if (!programmaticEdit) actions.draftChanged(s.toString());
            }
            @Override public void afterTextChanged(Editable s) {}
        });
        refreshSendButton();
        list.setOnScrollListener(new AbsListView.OnScrollListener() {
            @Override public void onScrollStateChanged(AbsListView view, int state) {
                list.scrolling = state != SCROLL_STATE_IDLE;
                if (!list.scrolling) list.finishScrolling();
                queueRead();
            }
            @Override public void onScroll(AbsListView view, int first, int visible, int total) {
                if (list.scrolling && !list.isInLayout()) list.rememberReadingPosition();
                updateJump();
                queueRead();
            }
        });
        requestFocus();
    }

    @Override protected void onSizeChanged(int width, int height, int oldWidth, int oldHeight) {
        super.onSizeChanged(width, height, oldWidth, oldHeight);
        queueRead();
    }

    void showConnection(String text, boolean typing) {
        connection.setText(typing ? "对方正在输入…" : text);
        connection.setVisibility(typing || !text.isEmpty() ? VISIBLE : GONE);
        connection.setTextColor(typing ? WINE : MUTED);
    }

    private TextView quickButton(String text, int icon, Runnable action) {
        TextView button = style.button(text, false, action);
        button.setBackground(style.selection(BLUSH, 12, 0));
        button.setAccessibilityLiveRegion(ACCESSIBILITY_LIVE_REGION_POLITE);
        button.setOnTouchListener((view, event) -> {
            if (view.isEnabled() && ValueAnimator.areAnimatorsEnabled() && event.getActionMasked() != MotionEvent.ACTION_MOVE) {
                float size = event.getActionMasked() == MotionEvent.ACTION_DOWN ? 0.94f : 1f;
                view.animate().scaleX(size).scaleY(size).setDuration(140).start();
            }
            return false;
        });
        button.setMinHeight(dp(44));
        button.setSingleLine(true);
        button.setTextSize(13);
        button.setPadding(dp(3), dp(4), dp(3), dp(4));
        button.setCompoundDrawablePadding(dp(3));
        button.setCompoundDrawables(null, style.icon(icon, 15, WINE), null, null);
        return button;
    }

    void showReply(JSONObject message) {
        replyBar.setVisibility(message == null ? GONE : VISIBLE);
        if (message != null) replyLabel.setText("回复" + (message.optBoolean("mine") ? "自己" : "对方")
                + "  ·  " + HeartApi.caption(message));
    }

    void showFeedback(String text) {
        feedback.setText(text);
        feedback.setVisibility(text.isEmpty() ? GONE : VISIBLE);
    }

    void applyAppearance(int fontSize, int color, Bitmap photo, int verticalSpacing, int transparency) {
        chatFont = fontSize;
        spacing = verticalSpacing;
        float opacity = (100 - transparency) / 100f;
        int backdrop = Color.rgb(
                Math.round(Color.red(PAPER) + (Color.red(color) - Color.red(PAPER)) * opacity),
                Math.round(Color.green(PAPER) + (Color.green(color) - Color.green(PAPER)) * opacity),
                Math.round(Color.blue(PAPER) + (Color.blue(color) - Color.blue(PAPER)) * opacity));
        conversation.setBackgroundColor(backdrop);
        wallpaper.setAlpha(opacity);
        wallpaper.setImageBitmap(photo);
        wallpaperText = photo == null && Color.luminance(backdrop) < 0.3 ? Color.WHITE : WINE_INK;
        empty.setTextColor(wallpaperText);
        editor.setTextSize(chatFont);
    }

    void setSending(boolean sending) {
        this.sending = sending;
        for (int i = 0; i < quickButtons.length; i++) {
            quickButtons[i].setEnabled(!sending && !delivered[i]);
        }
        holdToTalk.setEnabled(!sending);
        sendVoiceButton.setEnabled(!sending);
        refreshSendButton();
    }

    void startShortcut(String text) {
        for (int i = 0; i < SHORTCUTS.length; i++) {
            if (!SHORTCUTS[i].equals(text)) continue;
            pendingShortcut = i;
            quickButtons[i].setText("发送中");
            break;
        }
    }

    void finishShortcut(boolean success) {
        int i = pendingShortcut;
        pendingShortcut = -1;
        if (i < 0) return;
        TextView button = quickButtons[i];
        Runnable restore = () -> {
            delivered[i] = false;
            button.setEnabled(!sending);
            button.setText(SHORTCUTS[i]);
            button.setCompoundDrawables(null, style.icon(SHORTCUT_ICONS[i], 15, WINE), null, null);
        };
        if (!success) { restore.run(); return; }
        delivered[i] = true;
        button.setEnabled(false);
        button.setText("已送出");
        button.setCompoundDrawables(null, style.icon(R.drawable.hn_check, 15, WINE), null, null);
        if (ValueAnimator.areAnimatorsEnabled()) {
            button.setAlpha(.65f);
            button.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(160).start();
        }
        button.postDelayed(restore, 1600);
    }

    void dismissKeyboard() {
        getContext().getSystemService(InputMethodManager.class).hideSoftInputFromWindow(getWindowToken(), 0);
        requestFocus();
    }

    private void refreshSendButton() {
        boolean enabled = !sending && !draft().trim().isEmpty();
        sendButton.setEnabled(enabled);
        sendButton.setAlpha(enabled ? 1 : 0.65f);
    }

    String draft() { return editor.getText().toString(); }
    boolean editorFocused() { return editor.hasFocus(); }

    private void showTextComposer() {
        if (recording) actions.finishVoiceHold(false);
        voiceMode = false;
        updateComposerMode();
        if (editor.requestFocus()) {
            editor.post(() -> {
                if (editor.isShown() && editor.hasFocus()) {
                    getContext().getSystemService(InputMethodManager.class).showSoftInput(editor, InputMethodManager.SHOW_IMPLICIT);
                }
            });
        }
    }

    private void updateComposerMode() {
        studio.setVisibility(reviewingVoice ? VISIBLE : GONE);
        voiceCompose.setVisibility(!reviewingVoice && voiceMode ? VISIBLE : GONE);
        compose.setVisibility(!reviewingVoice && !voiceMode ? VISIBLE : GONE);
    }

    private void beginVoicePress() {
        if (holdToTalk.isPressed() && holdToTalk.isEnabled() && isShown() && !holdCancelled) {
            actions.startVoiceHold();
        }
    }

    private boolean handleVoicePress(View view, MotionEvent event) {
        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                if (!view.isEnabled() || recording) return false;
                voiceDownY = event.getRawY();
                holdCancelled = false;
                view.setPressed(true);
                updateVoiceButton();
                view.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
                postDelayed(startVoicePress, 50);
                return true;
            case MotionEvent.ACTION_MOVE:
                boolean cancel = voiceDownY - event.getRawY() > dp(54);
                if (holdCancelled != cancel) {
                    holdCancelled = cancel;
                    if (recording) updateVoiceButton();
                }
                return true;
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_CANCEL:
                removeCallbacks(startVoicePress);
                view.setPressed(false);
                boolean keep = event.getActionMasked() == MotionEvent.ACTION_UP
                        && voiceDownY - event.getRawY() <= dp(54);
                if (recording) actions.finishVoiceHold(keep);
                else updateVoiceButton();
                return true;
            default:
                return true;
        }
    }

    private void updateVoiceButton() {
        boolean pressed = holdToTalk.isPressed();
        int color = recording ? (holdCancelled ? VOICE_CANCEL : WINE) : (pressed ? VOICE_PRESSED : CARD);
        holdToTalk.setBackground(style.selection(color, 16, recording ? 0 : LINE));
        holdToTalk.setTextColor(recording ? Color.WHITE : WINE);
        holdToTalk.setText(recording ? (holdCancelled ? "松开取消" : "松开试听 · 上滑取消") : "按住说话");
        float scale = pressed ? 0.96f : 1f;
        holdToTalk.animate().scaleX(scale).scaleY(scale).setDuration(pressed ? 95 : 170).start();
    }

    void setRecording(boolean active) {
        recording = active;
        reviewingVoice = false;
        if (!active) holdToTalk.setPressed(false);
        updateVoiceButton();
        voiceClock.setVisibility(active ? VISIBLE : GONE);
        if (active) {
            voiceMode = true;
            voiceClock.setBase(android.os.SystemClock.elapsedRealtime());
            voiceClock.start();
        } else {
            voiceClock.stop();
        }
        updateComposerMode();
    }

    void reviewVoice(long duration) {
        setRecording(false);
        reviewingVoice = true;
        listen.setText("▶  试听 · " + Math.max(1, duration / 1000) + " 秒");
        updateComposerMode();
    }

    void setPlayingVoice(long sequence) {
        playingVoice = sequence;
        int first = list.getFirstVisiblePosition();
        for (int i = 0; i < list.getChildCount(); i++) {
            View row = list.getChildAt(i);
            JSONObject message = adapter.messageAt(first + i);
            if (row instanceof MessageRow && message != null && "voice".equals(message.optString("kind"))) {
                ((MessageRow) row).bindVoice(message);
            }
        }
    }

    void clearDraft() {
        programmaticEdit = true;
        editor.setText("");
        programmaticEdit = false;
    }

    private boolean nearLatest() {
        if (adapter.getCount() == 0) return true;
        if (list.getLastVisiblePosition() != adapter.getCount() - 1) return false;
        int children = list.getChildCount();
        return children == 0 || list.getChildAt(children - 1).getBottom() <= list.getHeight() - list.getPaddingBottom() + dp(32);
    }

    private void updateJump() {
        if (jump == null) return;
        int last = list.getLastVisiblePosition();
        int count = list.getChildCount();
        while (count > 0 && list.getChildAt(count - 1).getTop() >= list.getHeight()) {
            count--;
            last--;
        }
        boolean show = !list.following && count > 0 && adapter.getCount() - 1 - last >= 5;
        jump.setVisibility(show ? VISIBLE : GONE);
    }

    private void goLatest() {
        list.following = true;
        list.historyId = 0;
        list.alignAfterUpdate();
        jump.setVisibility(GONE);
        queueRead();
    }

    void setOlderLoading(boolean loading) {
        if (adapter.loadingOlder == loading) return;
        adapter.loadingOlder = loading;
        int first = list.getFirstVisiblePosition();
        if (adapter.hasOlder && first == 0 && list.getChildCount() > 0) {
            View row = list.getChildAt(0);
            if (row instanceof TextView) ((TextView) row).setText(loading ? "正在加载…" : "查看更早的消息");
        }
    }

    void renderMessages(Collection<JSONObject> messages, boolean older, boolean loaded, boolean scrollLatest,
                        boolean addedLatest, long newPeerRead) {
        peerRead = newPeerRead;
        adapter.messages.clear();
        for (JSONObject message : messages) {
            if (!"retracted".equals(message.optString("kind"))) adapter.messages.add(message);
        }
        adapter.hasOlder = older;
        adapter.notifyDataSetChanged();
        empty.setVisibility(adapter.messages.isEmpty() ? VISIBLE : GONE);
        empty.setText(loaded ? "发一声想你，开启你们的对话。" : "正在同步对话…");
        if (scrollLatest) goLatest();
        else {
            list.alignAfterUpdate();
            updateJump();
        }
        queueRead();
    }

    void shatter(long sequence) {
        if (!isShown() || !ValueAnimator.areAnimatorsEnabled()) return;
        // The adapter may already describe the next layout, especially when
        // several recalls arrive together. Look up the bound, visible row.
        MessageRow match = null;
        for (int i = 0; i < list.getChildCount(); i++) {
            View child = list.getChildAt(i);
            if (child instanceof MessageRow && ((MessageRow) child).boundSequence == sequence) {
                match = (MessageRow) child;
                break;
            }
        }
        if (match == null || !match.bubble.isShown()) return;
        Rect frame = new Rect();
        match.bubble.getDrawingRect(frame);
        conversation.offsetDescendantRectToMyCoords(match.bubble, frame);
        if (!frame.intersect(0, 0, conversation.getWidth(), conversation.getHeight())) return;
        Shards shards = new Shards(frame, match.boundMine ? WINE : SHORTCUT_INK);
        shards.setBounds(0, 0, conversation.getWidth(), conversation.getHeight());
        conversation.getOverlay().add(shards);
        ValueAnimator effect = ValueAnimator.ofFloat(0, 1);
        effect.setDuration(1180);
        effect.setInterpolator(new android.view.animation.LinearInterpolator());
        effect.addUpdateListener(value -> {
            shards.progress = (float) value.getAnimatedValue();
            shards.invalidateSelf();
        });
        effect.addListener(new AnimatorListenerAdapter() {
            @Override public void onAnimationEnd(Animator animation) { conversation.getOverlay().remove(shards); }
        });
        effect.start();
    }

    private final class Shards extends Drawable {
        private final Rect bubble;
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private float progress;
        private final int count;

        Shards(Rect bubble, int tint) {
            this.bubble = bubble;
            count = Math.max(32, Math.min(180, bubble.width() * bubble.height() / Math.max(1, dp(9) * dp(12))));
            paint.setColor(tint);
        }

        @Override public void draw(Canvas canvas) {
            for (int index = 0; index < count; index++) {
                float column = ((index * 755 + 43) % 1000) / 1000f;
                float row = ((index * 569 + 17) % 1000) / 1000f;
                float delay = (index * 37 % 17) / 118f;
                float t = Math.max(0, Math.min(1, (progress - delay) * 118f / 102f));
                float drift = t * (2 - t);
                float spread = dp(26 + index % 7 * 6);
                float x = bubble.left + column * bubble.width() + (column - .5f) * spread * drift;
                float y = bubble.top + row * bubble.height() + (row - .72f) * spread * drift
                        + dp(12 + index % 8) * t * t;
                float side = dp(3 + index % 4) * (1f - .66f * t);
                paint.setAlpha(Math.round(238 * (1 - t * t) * (.68f + row * .32f)));
                canvas.save();
                canvas.rotate(((index % 2 == 0 ? 1 : -1) * (65 + index % 9 * 13)) * t, x, y);
                canvas.drawRoundRect(x - side * .5f, y - side * .3f, x + side * .5f, y + side * .3f, 1, 1, paint);
                canvas.restore();
            }
        }

        @Override public void setAlpha(int alpha) { paint.setAlpha(alpha); }
        @Override public void setColorFilter(ColorFilter filter) { paint.setColorFilter(filter); }
        @Override public int getOpacity() { return PixelFormat.TRANSLUCENT; }
    }

    void queueRead() {
        removeCallbacks(readVisible);
        postDelayed(readVisible, 280);
    }

    private void readVisibleRows() {
        if (!hasWindowFocus() || !isShown()) return;
        long latest = 0;
        Rect visible = new Rect();
        int first = list.getFirstVisiblePosition();
        for (int i = 0; i < list.getChildCount(); i++) {
            JSONObject message = adapter.messageAt(first + i);
            if (message == null || message.optBoolean("mine") || "voice".equals(message.optString("kind"))) continue;
            View bubble = list.getChildAt(i).findViewWithTag("message");
            if (bubble != null && bubble.getHeight() > 0 && bubble.getLocalVisibleRect(visible)
                    && visible.height() >= Math.min(dp(64), (bubble.getHeight() + 1) / 2)) {
                latest = Math.max(latest, message.optLong("seq"));
            }
        }
        if (latest > 0) actions.read(latest);
    }

    private int dp(int amount) { return style.dp(amount); }

    // Remember what the user was reading independently of ListView's automatic
    // clamping. An IME close can temporarily fit the last row on screen.
    private final class ConversationList extends ListView {
        private boolean following = true;
        private boolean scrolling;
        private long historyId;
        private int historyTop;

        ConversationList(Context context) { super(context); }

        void rememberReadingPosition() {
            if (getChildCount() == 0 || getHeight() == 0) return;
            following = nearLatest();
            if (following) { historyId = 0; return; }
            for (int index = 0; index < getChildCount(); index++) {
                View child = getChildAt(index);
                if (!(child instanceof MessageRow)) continue;
                historyId = ((MessageRow) child).boundSequence;
                historyTop = child.getTop() - getPaddingTop();
                break;
            }
        }

        void finishScrolling() {
            rememberReadingPosition();
            if (following) {
                jump.setVisibility(GONE);
                if (canScrollVertically(1)) alignAfterUpdate();
            } else {
                updateJump();
            }
        }

        void alignAfterUpdate() {
            if (scrolling || adapter.getCount() == 0) return;
            if (following) {
                setSelection(adapter.getCount() - 1);
            } else if (historyId > 0) {
                int position = adapter.positionOf(historyId);
                if (position < 0) {
                    // If the anchor was recalled, keep the next visible row in place.
                    for (int i = 0; i < getChildCount() && position < 0; i++) {
                        View child = getChildAt(i);
                        if (!(child instanceof MessageRow)) continue;
                        historyId = ((MessageRow) child).boundSequence;
                        historyTop = child.getTop() - getPaddingTop();
                        position = adapter.positionOf(historyId);
                    }
                }
                if (position >= 0) setSelectionFromTop(position, historyTop);
            }
        }

        @Override protected void onSizeChanged(int width, int height, int oldWidth, int oldHeight) {
            super.onSizeChanged(width, height, oldWidth, oldHeight);
            if (width <= 0 || height <= 0 || scrolling) return;
            View newest = getChildAt(getChildCount() - 1);
            if (following && newest != null && getLastVisiblePosition() == adapter.getCount() - 1) {
                setSelectionFromTop(getLastVisiblePosition(), height - getPaddingTop() - getPaddingBottom() - newest.getHeight());
            } else alignAfterUpdate();
        }

        @Override protected void onLayout(boolean changed, int left, int top, int right, int bottom) {
            super.onLayout(changed, left, top, right, bottom);
            if (scrolling || getChildCount() == 0 || getHeight() <= 0) return;
            if (!following) {
                updateJump();
                return;
            }
            // Photos, multiline drafts and quotes can finish measuring after onSizeChanged.
            // Correct only the remaining distance, without starting a second animation.
            if (getLastVisiblePosition() == adapter.getCount() - 1) {
                int gap = getChildAt(getChildCount() - 1).getBottom() + getPaddingBottom() - getHeight();
                if (gap > 0) scrollListBy(gap);
            }
        }
    }

    private static int messageIcon(String kind, String caption) {
        if ("miss".equals(kind)) return R.drawable.hn_heart;
        if ("goodnight".equals(kind)) return R.drawable.quick_moon;
        if (!"note".equals(kind)) return 0;
        switch (caption) {
            case "想你了": return R.drawable.hn_heart;
            case "在干嘛": return R.drawable.hn_chat;
            case "工作中": return R.drawable.quick_work;
            case "晚安啦": return R.drawable.quick_moon;
            default: return 0;
        }
    }

    private static ZonedDateTime timestamp(JSONObject message) {
        try {
            Object value = message.opt("at");
            Instant at = value instanceof Number ? Instant.ofEpochMilli(((Number) value).longValue()) : Instant.parse(String.valueOf(value));
            return at.atZone(DISPLAY_ZONE);
        } catch (RuntimeException invalid) {
            return null;
        }
    }

    private static String dayLabel(LocalDate date) {
        LocalDate today = LocalDate.now(DISPLAY_ZONE);
        if (date.equals(today)) return "今天";
        if (date.equals(today.minusDays(1))) return "昨天";
        return date.format(date.getYear() == today.getYear() ? SHORT_DATE : LONG_DATE);
    }

    private final class ChatAdapter extends BaseAdapter {
        static final long OLDER_ID = -1;
        private final ArrayList<JSONObject> messages = new ArrayList<>();
        private boolean hasOlder;
        private boolean loadingOlder;

        @Override public int getCount() { return messages.size() + (hasOlder ? 1 : 0); }
        @Override public Object getItem(int position) { return messageAt(position); }
        @Override public long getItemId(int position) {
            JSONObject message = messageAt(position);
            return message == null ? OLDER_ID : message.optLong("seq");
        }
        @Override public boolean hasStableIds() { return true; }
        @Override public int getViewTypeCount() { return 2; }
        @Override public int getItemViewType(int position) { return hasOlder && position == 0 ? 0 : 1; }

        JSONObject messageAt(int position) {
            int index = position - (hasOlder ? 1 : 0);
            return index < 0 || index >= messages.size() ? null : messages.get(index);
        }

        int positionOf(long seq) {
            int lo = 0;
            int hi = messages.size() - 1;
            while (lo <= hi) {
                int mid = (lo + hi) / 2;
                long candidate = messages.get(mid).optLong("seq");
                if (candidate == seq) return mid + (hasOlder ? 1 : 0);
                if (candidate < seq) lo = mid + 1;
                else hi = mid - 1;
            }
            return -1;
        }

        @Override public View getView(int position, View convert, ViewGroup parent) {
            JSONObject message = messageAt(position);
            if (message == null) {
                TextView older = convert instanceof TextView ? (TextView) convert : style.label("", 13, WINE);
                older.setGravity(Gravity.CENTER);
                older.setTextColor(wallpaperText);
                older.setMinHeight(dp(48));
                older.setText(loadingOlder ? "正在加载…" : "查看更早的消息");
                return older;
            }
            MessageRow row = convert instanceof MessageRow ? (MessageRow) convert : new MessageRow();
            row.bind(message, messageAt(position - 1));
            return row;
        }
    }

    private final class MessageRow extends LinearLayout {
        private long boundSequence;
        private boolean boundMine;
        private final TextView day;
        private final LinearLayout aligned;
        private final LinearLayout bubble;
        private final TextView quoted;
        private final TextView body;
        private final TextView meta;
        private final ImageView image;
        private String imageId = "";

        MessageRow() {
            super(ChatView.this.getContext());
            setOrientation(VERTICAL);
            setPadding(0, dp(3), 0, dp(4));
            day = style.label("", 12, MUTED);
            day.setGravity(Gravity.CENTER);
            day.setPadding(0, dp(6), 0, dp(9));
            addView(day, new LayoutParams(-1, -2));
            aligned = style.column();
            bubble = style.column();
            bubble.setTag("message");
            bubble.setPadding(dp(12), dp(7), dp(12), dp(6));
            quoted = style.label("", 12, WINE_INK);
            quoted.setMaxLines(2);
            quoted.setPadding(dp(7), dp(4), dp(7), dp(4));
            quoted.setEllipsize(TextUtils.TruncateAt.END);
            bubble.addView(quoted, new LayoutParams(-2, -2));
            body = style.label("", 16, INK);
            body.setLineSpacing(dp(2), 1);
            bubble.addView(body, new LayoutParams(-2, -2));
            image = new ImageView(ChatView.this.getContext());
            image.setScaleType(ImageView.ScaleType.FIT_CENTER);
            image.setAdjustViewBounds(true);
            image.setMaxHeight(dp(216));
            image.setBackground(style.surface(0xFFF0DBDF, 11, 0));
            image.setClipToOutline(true);
            image.setContentDescription("照片，点按查看");
            bubble.addView(image, new LayoutParams(dp(120), dp(86)));
            meta = style.label("", 11, MUTED);
            meta.setGravity(Gravity.END);
            bubble.addView(meta, new LayoutParams(-1, -2));
            aligned.addView(bubble, new LayoutParams(-2, -2));
            addView(aligned, new LayoutParams(-1, -2));
        }

        @Override protected void onMeasure(int widthSpec, int heightSpec) {
            int available = MeasureSpec.getSize(widthSpec);
            int photoWidth = Math.min(dp(216), Math.max(1, available * 79 / 100 - dp(12)));
            if (image.getMaxWidth() != photoWidth) image.setMaxWidth(photoWidth);
            super.onMeasure(widthSpec, heightSpec);
        }

        void bindVoice(JSONObject message) {
            JSONObject media = message.optJSONObject("voice");
            long millis = media == null ? 0 : media.optLong("durationMs");
            boolean active = message.optLong("seq") == playingVoice;
            String duration = millis > 0 ? " · " + Math.max(1, Math.round(millis / 1000.0)) + " 秒" : "";
            body.setText((active ? "■  停止语音" : "▶  播放语音") + duration);
        }

        void bind(JSONObject message, JSONObject previous) {
            boundSequence = message.optLong("seq");
            boundMine = message.optBoolean("mine");
            setPadding(0, dp(spacing / 2), 0, dp((spacing + 1) / 2));
            ZonedDateTime currentTime = timestamp(message);
            ZonedDateTime previousTime = previous == null ? null : timestamp(previous);
            boolean showDay = currentTime != null
                    && (previousTime == null || !currentTime.toLocalDate().equals(previousTime.toLocalDate()));
            day.setVisibility(showDay ? VISIBLE : GONE);
            day.setTextColor(wallpaperText);
            if (showDay) day.setText(dayLabel(currentTime.toLocalDate()));

            boolean mine = message.optBoolean("mine");
            String kind = message.optString("kind");
            String caption = HeartApi.caption(message);
            int icon = messageIcon(kind, caption);
            boolean shortcut = icon != 0;
            boolean removed = "retracted".equals(kind);
            boolean outgoing = mine && !shortcut;
            aligned.setGravity(mine ? Gravity.END : Gravity.START);
            int maxText = Math.min(dp(480), Math.max(dp(104), (list.getWidth() - dp(32)) * 79 / 100 - dp(24)));
            body.setMaxWidth(maxText);
            quoted.setMaxWidth(maxText);
            bubble.setMinimumWidth(dp(mine ? 110 : 78));
            int fill = removed ? Color.TRANSPARENT : shortcut ? LAVENDER : outgoing ? WINE : CARD;
            int stroke = removed || outgoing ? 0 : shortcut ? SHORTCUT_BORDER : LINE;
            bubble.setBackground(style.surface(fill, 17, stroke));
            body.setTextSize(chatFont);
            body.setTextColor(removed ? wallpaperText : shortcut ? SHORTCUT_INK : outgoing ? Color.WHITE : INK);
            body.setText(caption);
            body.setCompoundDrawablePadding(shortcut ? dp(5) : 0);
            body.setCompoundDrawablesRelative(shortcut ? style.icon(icon, 18, SHORTCUT_INK) : null, null, null, null);
            body.setTypeface(shortcut ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
            if ("voice".equals(kind)) bindVoice(message);
            JSONObject photo = message.optJSONObject("photo");
            String id = photo == null || removed ? "" : photo.optString("id");
            boolean changedPhoto = !id.equals(imageId);
            int horizontalPadding = dp(id.isEmpty() ? 12 : 6);
            bubble.setPadding(horizontalPadding, dp(4), horizontalPadding, dp(4));
            imageId = id;
            image.setVisibility(id.isEmpty() ? GONE : VISIBLE);
            body.setVisibility(id.isEmpty() ? VISIBLE : GONE);
            if (changedPhoto) {
                image.setImageDrawable(null);
                image.setLayoutParams(new LayoutParams(dp(120), dp(86)));
            }
            if (!id.isEmpty() && image.getDrawable() == null) {
                actions.thumbnail(photo, bitmap -> {
                    if (!id.equals(imageId) || bitmap == null) return;
                    image.setLayoutParams(new LayoutParams(-2, -2));
                    image.setImageBitmap(bitmap);
                });
            }

            JSONObject reply = message.optJSONObject("reply");
            quoted.setVisibility(reply == null ? GONE : VISIBLE);
            if (reply != null) {
                quoted.setBackground(style.surface(outgoing ? 0x29FFFFFF : 0xFFF6E4E4, 8, 0));
                quoted.setTextColor(outgoing ? Color.WHITE : WINE_INK);
                quoted.setText((reply.optBoolean("mine") ? "我" : "对方") + "  ·  " + HeartApi.caption(reply));
            }

            String time = currentTime == null ? "" : currentTime.format(TIME);
            boolean read = "voice".equals(kind) ? message.optBoolean("voiceRead") : message.optLong("seq") <= peerRead;
            String receipt = mine && !removed ? (read ? "已读" : "未读") : "";
            meta.setText(time + (time.isEmpty() || receipt.isEmpty() ? "" : "  ·  ") + receipt);
            meta.setTextColor(removed ? wallpaperText : outgoing ? 0xFFF7DCE7 : MUTED);
            meta.setVisibility(time.isEmpty() && receipt.isEmpty() ? GONE : VISIBLE);
        }
    }
}

package fun.royalgc.heartnote;

import static fun.royalgc.heartnote.HeartStyle.BLUSH;
import static fun.royalgc.heartnote.HeartStyle.CARD;
import static fun.royalgc.heartnote.HeartStyle.INK;
import static fun.royalgc.heartnote.HeartStyle.LINE;
import static fun.royalgc.heartnote.HeartStyle.MUTED;
import static fun.royalgc.heartnote.HeartStyle.PAPER;
import static fun.royalgc.heartnote.HeartStyle.WINE;
import static fun.royalgc.heartnote.HeartStyle.WINE_INK;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.text.Editable;
import android.text.InputFilter;
import android.text.InputType;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.InputMethodManager;
import android.widget.AbsListView;
import android.widget.BaseAdapter;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Locale;
import org.json.JSONObject;

final class ChatView extends LinearLayout {
    interface Actions {
        void send(String kind);
        void showMenu(View anchor);
        void editAnniversary();
        void loadOlder();
        void quote(JSONObject message);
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
    private static final String[][] EMOJI = {
            {"❤️", "🥰", "😘", "🫂", "🌙", "✨"},
            {"🍓", "💌", "🐱", "🐶", "☀️", "🌷"}
    };

    private final HeartStyle style;
    private final Actions actions;
    private final ChatAdapter adapter = new ChatAdapter();
    private final ListView list;
    private final TextView empty;
    private final TextView jump;
    private final TextView connection;
    private final LinearLayout anniversaryCard;
    private final TextView anniversaryTitle;
    private final TextView anniversaryDetails;
    private final LinearLayout emojiPanel;
    private final LinearLayout replyBar;
    private final TextView replyLabel;
    private final TextView feedback;
    private final EditText editor;
    private final TextView sendButton;
    private final Runnable readVisible = this::readVisibleRows;
    private boolean programmaticEdit;
    private boolean sending;
    private int listUpdate;
    private long peerRead;

    ChatView(Context context, Actions actions, String draft, JSONObject reply) {
        super(context);
        this.actions = actions;
        style = new HeartStyle(context);
        setOrientation(VERTICAL);
        setBackgroundColor(PAPER);
        setFocusableInTouchMode(true);

        LinearLayout header = new LinearLayout(context);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(17), dp(6), dp(14), dp(7));
        TextView icon = style.label("♡", 25, Color.WHITE);
        icon.setGravity(Gravity.CENTER);
        icon.setBackground(style.ribbon(0xFFAF5570, WINE, 16));
        icon.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        header.addView(icon, new LayoutParams(dp(42), dp(42)));
        LinearLayout title = style.column();
        title.setPadding(dp(11), 0, 0, 0);
        TextView name = style.label("心上铃", 24, INK);
        name.setTypeface(Typeface.create("serif", Typeface.BOLD));
        title.addView(name);
        connection = style.label("正在连接…", 12, MUTED);
        connection.setAccessibilityLiveRegion(ACCESSIBILITY_LIVE_REGION_POLITE);
        title.addView(connection);
        header.addView(title, new LayoutParams(0, -2, 1));
        TextView menu = style.button("⋯", false, () -> {});
        menu.setTextSize(24);
        menu.setContentDescription("对话设置");
        menu.setOnClickListener(actions::showMenu);
        header.addView(menu, new LayoutParams(dp(48), -2));
        addView(header);

        anniversaryCard = new LinearLayout(context);
        anniversaryCard.setGravity(Gravity.CENTER_VERTICAL);
        anniversaryCard.setPadding(dp(12), dp(6), dp(12), dp(6));
        anniversaryCard.setMinimumHeight(dp(58));
        anniversaryCard.setBackground(style.ribbon(0xFFFFE7DC, 0xFFF3D5DC, 19));
        TextView calendar = style.label("♥", 18, WINE);
        calendar.setGravity(Gravity.CENTER);
        calendar.setBackground(style.surface(0xA8FFFBF6, 12, 0));
        calendar.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        anniversaryCard.addView(calendar, new LayoutParams(dp(34), dp(34)));
        LinearLayout dateText = style.column();
        dateText.setPadding(dp(10), 0, dp(3), 0);
        anniversaryTitle = style.label("", 15, INK);
        anniversaryTitle.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        anniversaryDetails = style.label("", 12, MUTED);
        dateText.addView(anniversaryTitle);
        dateText.addView(anniversaryDetails);
        anniversaryCard.addView(dateText, new LayoutParams(0, -2, 1));
        TextView editDate = style.label("›", 24, WINE);
        editDate.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        anniversaryCard.addView(editDate);
        anniversaryCard.setOnClickListener(view -> actions.editAnniversary());
        anniversaryCard.setFocusable(true);
        LayoutParams dateLayout = new LayoutParams(-1, -2);
        dateLayout.setMargins(dp(17), dp(3), dp(17), dp(7));
        addView(anniversaryCard, dateLayout);
        showAnniversary(null);

        FrameLayout conversation = new FrameLayout(context);
        list = new ListView(context);
        list.setAdapter(adapter);
        list.setStackFromBottom(true);
        list.setDivider(null);
        list.setDividerHeight(0);
        list.setPadding(dp(16), dp(5), dp(16), dp(7));
        list.setClipToPadding(false);
        list.setOverScrollMode(OVER_SCROLL_IF_CONTENT_SCROLLS);
        list.setSelector(android.R.color.transparent);
        list.setVerticalScrollBarEnabled(false);
        list.setOnItemClickListener((parent, view, position, id) -> {
            if (id == ChatAdapter.OLDER_ID && !adapter.loadingOlder) actions.loadOlder();
        });
        list.setOnItemLongClickListener((parent, view, position, id) -> {
            JSONObject message = adapter.messageAt(position);
            if (message == null) return false;
            actions.quote(message);
            return true;
        });
        conversation.addView(list, new FrameLayout.LayoutParams(-1, -1));
        empty = style.label("正在同步对话…", 14, MUTED);
        empty.setPadding(dp(24), dp(10), dp(24), dp(10));
        empty.setGravity(Gravity.CENTER);
        conversation.addView(empty, new FrameLayout.LayoutParams(-1, -1, Gravity.CENTER));
        jump = style.button("↓  回到最新", false, this::goLatest);
        jump.setVisibility(GONE);
        FrameLayout.LayoutParams jumpLayout = new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER_HORIZONTAL | Gravity.BOTTOM);
        jumpLayout.bottomMargin = dp(8);
        conversation.addView(jump, jumpLayout);
        addView(conversation, new LayoutParams(-1, 0, 1));

        View divider = new View(context);
        divider.setBackgroundColor(LINE);
        addView(divider, new LayoutParams(-1, dp(1)));

        LinearLayout controls = style.column();
        controls.setPadding(dp(14), dp(2), dp(14), dp(7));
        controls.setBackgroundColor(CARD);
        LinearLayout quick = new LinearLayout(context);
        quick.addView(style.button("♥ 想你了", true, () -> actions.send("miss")), chipLayout(1.33f, false));
        quick.addView(style.button("抱抱", false, () -> actions.send("hug")), chipLayout(1, true));
        quick.addView(style.button("晚安", false, () -> actions.send("goodnight")), chipLayout(1, true));
        quick.addView(style.button("到家啦", false, () -> actions.send("home")), chipLayout(1, true));
        controls.addView(quick, new LayoutParams(-1, -2));

        emojiPanel = style.column();
        emojiPanel.setVisibility(GONE);
        for (String[] icons : EMOJI) {
            LinearLayout line = new LinearLayout(context);
            for (String emoji : icons) {
                TextView button = style.button(emoji, false, () -> insertEmoji(emoji));
                button.setTextSize(21);
                line.addView(button, chipLayout(1, true));
            }
            style.add(emojiPanel, line, 4);
        }
        controls.addView(emojiPanel);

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

        LinearLayout compose = new LinearLayout(context);
        compose.setGravity(Gravity.BOTTOM);
        TextView emoji = style.button("☺", false, this::toggleEmoji);
        emoji.setTextSize(21);
        emoji.setContentDescription("表情");
        compose.addView(emoji, new LayoutParams(dp(47), -2));
        editor = new EditText(context);
        editor.setTextColor(INK);
        editor.setHintTextColor(MUTED);
        editor.setTextSize(15);
        editor.setGravity(Gravity.TOP | Gravity.START);
        editor.setHint("写条消息…");
        editor.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        editor.setMinHeight(dp(48));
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
                queueRead();
            }
            @Override public void onScroll(AbsListView view, int first, int visible, int total) {
                if (nearLatest()) jump.setVisibility(GONE);
                queueRead();
            }
        });
        requestFocus();
    }

    private LayoutParams chipLayout(float weight, boolean margin) {
        LayoutParams params = new LayoutParams(0, -2, weight);
        if (margin) params.leftMargin = dp(5);
        return params;
    }

    @Override protected void onSizeChanged(int width, int height, int oldWidth, int oldHeight) {
        super.onSizeChanged(width, height, oldWidth, oldHeight);
        if (anniversaryCard != null) {
            boolean shortView = height < dp(410);
            anniversaryCard.setVisibility(shortView ? GONE : VISIBLE);
        }
        queueRead();
    }

    void showConnection(String text, boolean typing) {
        connection.setText(typing ? "对方正在输入…" : text);
        connection.setTextColor(typing ? WINE : MUTED);
    }

    void showAnniversary(LocalDate date) {
        if (date == null) {
            anniversaryTitle.setText("我们的纪念日");
            anniversaryDetails.setText("一起选个日子");
            anniversaryCard.setContentDescription("设置我们的纪念日");
            return;
        }
        long days = Math.max(1, ChronoUnit.DAYS.between(date, LocalDate.now(ANNIVERSARY_ZONE)) + 1);
        anniversaryTitle.setText("在一起的第 " + days + " 天");
        anniversaryDetails.setText(date.format(LONG_DATE));
        anniversaryCard.setContentDescription(anniversaryTitle.getText() + "，" + anniversaryDetails.getText() + "，编辑纪念日");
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

    void setSending(boolean sending) {
        this.sending = sending;
        refreshSendButton();
    }

    private void refreshSendButton() {
        boolean enabled = !sending && !draft().trim().isEmpty();
        sendButton.setEnabled(enabled);
        sendButton.setAlpha(enabled ? 1 : 0.65f);
    }

    String draft() { return editor.getText().toString(); }
    boolean editorFocused() { return editor.hasFocus() || emojiPanel.getVisibility() == VISIBLE; }

    void clearDraft() {
        programmaticEdit = true;
        editor.setText("");
        programmaticEdit = false;
    }

    private void toggleEmoji() {
        boolean opening = emojiPanel.getVisibility() != VISIBLE;
        emojiPanel.setVisibility(opening ? VISIBLE : GONE);
        if (opening) {
            InputMethodManager keyboard = getContext().getSystemService(InputMethodManager.class);
            keyboard.hideSoftInputFromWindow(editor.getWindowToken(), 0);
        }
    }

    private void insertEmoji(String value) {
        editor.requestFocus();
        int first = editor.getSelectionStart();
        int last = editor.getSelectionEnd();
        if (first < 0 || last < 0) editor.append(value);
        else editor.getText().replace(Math.min(first, last), Math.max(first, last), value);
    }

    private boolean nearLatest() {
        if (adapter.getCount() == 0) return true;
        if (list.getLastVisiblePosition() != adapter.getCount() - 1) return false;
        int children = list.getChildCount();
        return children == 0 || list.getChildAt(children - 1).getBottom() <= list.getHeight() + dp(78);
    }

    private void goLatest() {
        list.setSelection(Math.max(0, adapter.getCount() - 1));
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
        int generation = ++listUpdate;
        boolean wasNearLatest = nearLatest();
        long anchor = 0;
        int anchorTop = list.getPaddingTop();
        for (int index = 0; index < list.getChildCount(); index++) {
            long id = adapter.getItemId(list.getFirstVisiblePosition() + index);
            if (id > 0) {
                anchor = id;
                anchorTop = list.getChildAt(index).getTop();
                break;
            }
        }

        peerRead = newPeerRead;
        adapter.messages.clear();
        adapter.messages.addAll(messages);
        adapter.hasOlder = older;
        adapter.notifyDataSetChanged();
        empty.setVisibility(adapter.messages.isEmpty() ? VISIBLE : GONE);
        empty.setText(loaded ? "发一声想你，开启你们的对话。" : "正在同步对话…");
        if (scrollLatest || (wasNearLatest && addedLatest)) {
            list.post(() -> { if (generation == listUpdate) goLatest(); });
        } else if (anchor > 0) {
            int position = adapter.positionOf(anchor);
            if (position >= 0) list.setSelectionFromTop(position, anchorTop - list.getPaddingTop());
            if (addedLatest) jump.setVisibility(VISIBLE);
        }
        queueRead();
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
            if (message == null || message.optBoolean("mine")) continue;
            View bubble = list.getChildAt(i).findViewWithTag("message");
            if (bubble != null && bubble.getHeight() > 0 && bubble.getLocalVisibleRect(visible)
                    && visible.height() >= Math.min(dp(64), (bubble.getHeight() + 1) / 2)) {
                latest = Math.max(latest, message.optLong("seq"));
            }
        }
        if (latest > 0) actions.read(latest);
    }

    private int dp(int amount) { return style.dp(amount); }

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
        private final TextView day;
        private final LinearLayout aligned;
        private final LinearLayout bubble;
        private final TextView quoted;
        private final TextView body;
        private final TextView meta;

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
            meta = style.label("", 11, MUTED);
            meta.setGravity(Gravity.END);
            bubble.addView(meta, new LayoutParams(-1, -2));
            aligned.addView(bubble, new LayoutParams(-2, -2));
            addView(aligned, new LayoutParams(-1, -2));
        }

        void bind(JSONObject message, JSONObject previous) {
            ZonedDateTime currentTime = timestamp(message);
            ZonedDateTime previousTime = previous == null ? null : timestamp(previous);
            boolean showDay = currentTime != null
                    && (previousTime == null || !currentTime.toLocalDate().equals(previousTime.toLocalDate()));
            day.setVisibility(showDay ? VISIBLE : GONE);
            if (showDay) day.setText(dayLabel(currentTime.toLocalDate()));

            boolean mine = message.optBoolean("mine");
            boolean miss = "miss".equals(message.optString("kind"));
            aligned.setGravity(mine ? Gravity.END : Gravity.START);
            int maxText = Math.min(dp(480), Math.max(dp(104), (list.getWidth() - dp(32)) * 79 / 100 - dp(24)));
            body.setMaxWidth(maxText);
            quoted.setMaxWidth(maxText);
            bubble.setMinimumWidth(dp(mine ? 110 : 78));
            bubble.setBackground(style.surface(mine ? WINE : miss ? BLUSH : CARD, 17, mine ? 0 : LINE));
            body.setTextColor(mine ? Color.WHITE : miss ? WINE_INK : INK);
            body.setText((miss ? "♥  " : "") + HeartApi.caption(message));
            body.setTypeface(miss ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);

            JSONObject reply = message.optJSONObject("reply");
            quoted.setVisibility(reply == null ? GONE : VISIBLE);
            if (reply != null) {
                quoted.setBackground(style.surface(mine ? 0x29FFFFFF : 0xFFF6E4E4, 8, 0));
                quoted.setTextColor(mine ? Color.WHITE : WINE_INK);
                quoted.setText((reply.optBoolean("mine") ? "我" : "对方") + "  ·  " + HeartApi.caption(reply));
            }

            String time = currentTime == null ? "" : currentTime.format(TIME);
            String receipt = mine ? (message.optLong("seq") <= peerRead ? "已读" : "已送达") : "";
            meta.setText(time + (time.isEmpty() || receipt.isEmpty() ? "" : "  ·  ") + receipt);
            meta.setTextColor(mine ? 0xFFF7DCE7 : MUTED);
            meta.setVisibility(time.isEmpty() && receipt.isEmpty() ? GONE : VISIBLE);
        }
    }
}

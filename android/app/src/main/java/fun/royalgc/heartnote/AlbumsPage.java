package fun.royalgc.heartnote;

import static fun.royalgc.heartnote.HeartStyle.BLUSH;
import static fun.royalgc.heartnote.HeartStyle.CARD;
import static fun.royalgc.heartnote.HeartStyle.INK;
import static fun.royalgc.heartnote.HeartStyle.LAVENDER;
import static fun.royalgc.heartnote.HeartStyle.LINE;
import static fun.royalgc.heartnote.HeartStyle.MUTED;
import static fun.royalgc.heartnote.HeartStyle.PAPER;
import static fun.royalgc.heartnote.HeartStyle.WINE;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.content.res.ColorStateList;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.FrameLayout;
import android.widget.GridView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.File;
import java.util.Collections;
import java.util.List;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONObject;

final class AlbumsPage extends LinearLayout {
    interface Actions {
        void pickPrivatePhoto();
        void listPrivatePhotos();
        void olderPrivatePhotos();
        void backUpLocalPhotos();
        void privateThumbnail(VaultPhoto photo, Consumer<Bitmap> result);
        void openPrivatePhoto(VaultPhoto photo);
        void loadMealDate(LocalDate date);
        void manageMeal(String kind, JSONObject meal);
        void openMealPhoto(JSONObject meal);
        void mealThumbnail(JSONObject photo, Consumer<Bitmap> result);
    }

    static final int PRIVATE = 0;
    static final int MEALS = 1;

    static final class VaultPhoto {
        final String id;
        final File local;
        final JSONObject cloud;
        final long time;

        VaultPhoto(String id, File local, JSONObject cloud, long time) {
            this.id = id;
            this.local = local;
            this.cloud = cloud;
            this.time = time;
        }

        boolean mine() { return cloud == null || cloud.optBoolean("mine"); }
    }

    private static final String[] SLOTS = {"breakfast", "lunch", "dinner"};
    private static final String[] SLOT_LABELS = {"早餐", "午餐", "晚餐"};
    private static final LocalDate MEAL_START = LocalDate.of(2026, 12, 4);
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("M月d日 EEEE", Locale.SIMPLIFIED_CHINESE);
    private final HeartStyle style;
    private final Actions actions;
    private final TextView[] tabs = new TextView[2];
    private final LinearLayout vault;
    private final LinearLayout meals;
    private final TextView privateEmpty;
    private final TextView privateStatus;
    private final TextView privateOlder;
    private final FileAdapter files = new FileAdapter();
    private final TextView yesterday;
    private final TextView dateLabel;
    private final TextView tomorrow;
    private final TextView backToday;
    private final TextView mealStatus;
    private final LinearLayout mealRows;
    private LocalDate today = LocalDate.now(ChatView.ANNIVERSARY_ZONE);
    private LocalDate selectedDate = today;
    private boolean slidingDay;
    private LocalDate firstDate = MEAL_START;
    private JSONArray entries = new JSONArray();
    private String mealNotice = "";
    private boolean paired;
    private int role;
    private int section;

    AlbumsPage(Context context, Actions actions, int initialSection) {
        super(context);
        style = new HeartStyle(context);
        this.actions = actions;
        setOrientation(VERTICAL);
        setBackgroundColor(PAPER);

        TextView title = style.pageTitle("照片");
        title.setPadding(dp(16), dp(9), dp(16), dp(3));
        addView(title, new LayoutParams(-1, -2));
        LinearLayout choices = new LinearLayout(context);
        choices.setPadding(dp(16), dp(3), dp(16), dp(3));
        String[] labels = {"私密相册", "吃饭打卡"};
        int[] tabOrder = {MEALS, PRIVATE};
        for (int index = 0; index < tabOrder.length; index++) {
            int tab = tabOrder[index];
            tabs[tab] = style.compactButton(labels[tab], false, () -> select(tab, true));
            choices.addView(tabs[tab], half(index > 0));
        }
        addView(choices);

        FrameLayout body = new FrameLayout(context);
        addView(body, new LayoutParams(-1, 0, 1));
        vault = style.column();
        vault.setPadding(dp(16), dp(6), dp(16), dp(10));
        privateStatus = style.label("云端相册仅你们两人可见。", 12, MUTED);
        privateStatus.setAccessibilityLiveRegion(ACCESSIBILITY_LIVE_REGION_POLITE);
        add(vault, privateStatus, 0);
        LinearLayout vaultActions = new LinearLayout(context);
        vaultActions.addView(style.compactButton("添加照片", true, actions::pickPrivatePhoto), half(false));
        vaultActions.addView(style.compactButton("刷新云端", false, actions::listPrivatePhotos), half(true));
        vaultActions.addView(style.compactButton("备份本机照片", false, actions::backUpLocalPhotos), half(true));
        add(vault, vaultActions, 5);
        FrameLayout listing = new FrameLayout(context);
        GridView grid = new GridView(context);
        grid.setNumColumns(3);
        grid.setHorizontalSpacing(dp(8));
        grid.setVerticalSpacing(dp(8));
        grid.setStretchMode(GridView.STRETCH_COLUMN_WIDTH);
        grid.setAdapter(files);
        grid.setOnItemClickListener((parent, item, position, id) -> actions.openPrivatePhoto(files.getItem(position)));
        listing.addView(grid, new FrameLayout.LayoutParams(-1, -1));
        privateEmpty = style.label("还没有存入照片", 14, MUTED);
        privateEmpty.setGravity(Gravity.CENTER);
        listing.addView(privateEmpty, new FrameLayout.LayoutParams(-1, -1));
        LayoutParams listParams = new LayoutParams(-1, 0, 1);
        listParams.topMargin = dp(10);
        vault.addView(listing, listParams);
        privateOlder = style.compactButton("加载更早的照片", false, actions::olderPrivatePhotos);
        privateOlder.setVisibility(GONE);
        add(vault, privateOlder, 5);
        body.addView(vault, new FrameLayout.LayoutParams(-1, -1));

        meals = new MealSwipeLayout(context);
        meals.setPadding(dp(16), dp(6), dp(16), dp(10));
        LinearLayout calendar = new LinearLayout(context);
        calendar.setGravity(Gravity.CENTER_VERTICAL);
        yesterday = style.compactButton("‹", false, () -> setDate(selectedDate.minusDays(1)));
        yesterday.setContentDescription("前一天");
        calendar.addView(yesterday, new LayoutParams(dp(42), -2));
        dateLabel = style.label("", 13, INK);
        dateLabel.setGravity(Gravity.CENTER);
        dateLabel.setAccessibilityLiveRegion(ACCESSIBILITY_LIVE_REGION_POLITE);
        LayoutParams dateParams = new LayoutParams(0, -2, 1);
        dateParams.setMargins(dp(6), 0, dp(6), 0);
        calendar.addView(dateLabel, dateParams);
        tomorrow = style.compactButton("›", false, () -> setDate(selectedDate.plusDays(1)));
        tomorrow.setContentDescription("后一天");
        calendar.addView(tomorrow, new LayoutParams(dp(42), -2));
        backToday = style.compactButton("回今天", false, () -> setDate(today));
        LayoutParams todayParams = new LayoutParams(-2, -2);
        todayParams.leftMargin = dp(6);
        calendar.addView(backToday, todayParams);
        meals.addView(calendar);
        mealStatus = style.label("", 13, MUTED);
        mealStatus.setPadding(0, dp(5), 0, 0);
        meals.addView(mealStatus);
        mealRows = style.column();
        meals.addView(mealRows, new LayoutParams(-1, 0, 1));
        body.addView(meals, new FrameLayout.LayoutParams(-1, -1));

        select(initialSection == MEALS ? MEALS : PRIVATE, false);
        showMeals("");
    }

    private final class MealSwipeLayout extends LinearLayout {
        private float startX;
        private float startY;

        MealSwipeLayout(Context context) {
            super(context);
            setOrientation(VERTICAL);
        }

        private boolean horizontal(MotionEvent event, int threshold) {
            float dx = Math.abs(event.getX() - startX);
            return dx >= dp(threshold) && dx > Math.abs(event.getY() - startY) * 1.35f;
        }

        @Override public boolean onInterceptTouchEvent(MotionEvent event) {
            if (event.getActionMasked() == MotionEvent.ACTION_DOWN) {
                startX = event.getX();
                startY = event.getY();
            }
            return event.getActionMasked() == MotionEvent.ACTION_MOVE && horizontal(event, 24);
        }

        @Override public boolean onTouchEvent(MotionEvent event) {
            if (slidingDay) return true;
            if (event.getActionMasked() == MotionEvent.ACTION_MOVE && horizontal(event, 24)
                    && ValueAnimator.areAnimatorsEnabled()) {
                float movement = event.getX() - startX;
                boolean canTurn = movement > 0 ? selectedDate.isAfter(firstDate) : selectedDate.isBefore(today);
                mealRows.setTranslationX(Math.max(-dp(90), Math.min(dp(90), movement * (canTurn ? .65f : .12f))));
            } else if (event.getActionMasked() == MotionEvent.ACTION_UP) {
                if (horizontal(event, 48)) {
                    setDate(selectedDate.plusDays(event.getX() > startX ? -1 : 1));
                } else {
                    restoreMealPosition();
                    performClick();
                }
            } else if (event.getActionMasked() == MotionEvent.ACTION_CANCEL) {
                restoreMealPosition();
            }
            return true;
        }

        @Override public boolean performClick() { return super.performClick(); }
    }

    int section() { return section; }
    LocalDate date() { return selectedDate; }

    void openMeals() {
        today = LocalDate.now(ChatView.ANNIVERSARY_ZONE);
        if (!selectedDate.equals(today)) entries = new JSONArray();
        selectedDate = today;
        select(MEALS, false);
    }

    boolean setPaired(boolean value) {
        if (paired == value) return false;
        paired = value;
        if (!value) {
            entries = new JSONArray();
            firstDate = MEAL_START;
        }
        showMeals("");
        return true;
    }

    void setRole(int value) {
        if (role == value) return;
        role = value;
        showMeals(mealNotice);
    }

    void refresh() {
        if (section == PRIVATE) actions.listPrivatePhotos();
        else {
            LocalDate now = LocalDate.now(ChatView.ANNIVERSARY_ZONE);
            boolean followToday = selectedDate.equals(today);
            today = now;
            if (followToday && !selectedDate.equals(now)) {
                selectedDate = now;
                entries = new JSONArray();
            }
            showMeals("");
            if (paired) actions.loadMealDate(selectedDate);
        }
    }

    private void select(int tab, boolean refresh) {
        if (tab != MEALS && slidingDay) {
            mealRows.animate().cancel();
            mealRows.setTranslationX(0);
            slidingDay = false;
        }
        section = tab;
        vault.setVisibility(tab == PRIVATE ? VISIBLE : GONE);
        meals.setVisibility(tab == MEALS ? VISIBLE : GONE);
        for (int index = 0; index < tabs.length; index++) {
            TextView choice = tabs[index];
            boolean active = index == tab;
            choice.setSelected(active);
            choice.setTextColor(active ? WINE : MUTED);
            choice.setBackground(style.selection(active ? BLUSH : CARD, 15, active ? 0 : LINE));
        }
        if (refresh) refresh();
    }

    void showPrivatePhotos(List<VaultPhoto> photos, boolean more, String status) {
        files.photos = photos;
        files.notifyDataSetChanged();
        privateEmpty.setVisibility(photos.isEmpty() ? VISIBLE : GONE);
        privateOlder.setVisibility(more ? VISIBLE : GONE);
        privateStatus.setText(status);
    }

    void showMeals(LocalDate date, LocalDate serverToday, LocalDate firstRecordedDay, JSONArray items) {
        if (!date.equals(selectedDate)) return;
        boolean rolledOver = date.equals(today) && serverToday.isAfter(today);
        LocalDate earliest = firstRecordedDay != null && firstRecordedDay.isBefore(MEAL_START) ? firstRecordedDay : MEAL_START;
        JSONArray updated = items == null ? new JSONArray() : items;
        boolean changed = !today.equals(serverToday) || !firstDate.equals(earliest)
                || !entries.toString().equals(updated.toString());
        today = serverToday;
        firstDate = earliest;
        if (rolledOver) selectedDate = today;
        entries = rolledOver ? new JSONArray() : updated;
        if (changed || !mealNotice.isEmpty()) showMeals("");
    }

    void mealFeedback(String text) { showMeals(text); }

    private void restoreMealPosition() {
        if (mealRows.getTranslationX() != 0) mealRows.animate().translationX(0).setDuration(140).start();
    }

    private void setDate(LocalDate date) {
        if (slidingDay) return;
        if (date.isAfter(today) || date.isBefore(firstDate) || date.equals(selectedDate)) {
            restoreMealPosition();
            return;
        }
        if (!ValueAnimator.areAnimatorsEnabled() || mealRows.getWidth() == 0) {
            showDate(date);
            return;
        }
        slidingDay = true;
        int distance = date.isAfter(selectedDate) ? mealRows.getWidth() : -mealRows.getWidth();
        mealRows.animate().translationX(-distance).setDuration(120).withEndAction(() -> {
            showDate(date);
            mealRows.setTranslationX(distance);
            mealRows.animate().translationX(0).setDuration(200).withEndAction(() -> slidingDay = false).start();
        }).start();
    }

    private void showDate(LocalDate date) {
        selectedDate = date;
        entries = new JSONArray();
        showMeals("");
        if (paired) actions.loadMealDate(date);
    }

    private void showMeals(String feedback) {
        mealNotice = feedback;
        dateLabel.setText((today.equals(selectedDate) ? "今天 · " : selectedDate.getYear() == today.getYear() ? "" : selectedDate.getYear() + "年 ")
                + selectedDate.format(DATE));
        boolean earlier = selectedDate.isBefore(today);
        boolean canGoBack = selectedDate.isAfter(firstDate);
        yesterday.setEnabled(canGoBack);
        yesterday.setAlpha(canGoBack ? 1 : 0.55f);
        tomorrow.setEnabled(earlier);
        tomorrow.setAlpha(earlier ? 1 : 0.55f);
        backToday.setVisibility(earlier ? VISIBLE : GONE);
        String status = !paired ? "配对后就能看到两个人的吃饭打卡。"
                : role == 0 && feedback.isEmpty() ? "正在同步打卡成员…" : feedback;
        mealStatus.setText(status);
        mealStatus.setVisibility(status.isEmpty() ? GONE : VISIBLE);
        mealRows.removeAllViews();
        if (!paired || role == 0) return;
        LinearLayout pair = new LinearLayout(getContext());
        for (boolean mine : new boolean[]{false, true}) {
            LayoutParams column = half(mine);
            column.height = LayoutParams.MATCH_PARENT;
            pair.addView(mealCard(mine ? MainActivity.SELF_NAME : MainActivity.PEER_NAME, mine), column);
        }
        LayoutParams pairLayout = new LayoutParams(-1, 0, 1);
        pairLayout.topMargin = dp(6);
        mealRows.addView(pair, pairLayout);
    }

    private LinearLayout mealCard(String name, boolean mine) {
        LinearLayout card = style.column();
        card.setBackground(style.surface(CARD, 19, LINE));
        card.setPadding(dp(8), dp(7), dp(8), dp(8));
        TextView owner = style.label(name, 15, mine ? WINE : INK);
        owner.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        owner.setPadding(dp(9), dp(5), dp(9), dp(5));
        owner.setBackground(style.surface(mine ? BLUSH : LAVENDER, 12, 0));
        add(card, owner, 0);
        for (int index = 0; index < SLOTS.length; index++) {
            addMealSlot(card, name, SLOTS[index], SLOT_LABELS[index], mine);
        }
        return card;
    }

    private void addMealSlot(LinearLayout card, String name, String kind, String slot, boolean mine) {
        JSONObject meal = mealAt(kind, mine);
        LinearLayout heading = new LinearLayout(getContext());
        heading.setGravity(Gravity.CENTER_VERTICAL);
        heading.addView(style.label(slot, 13, MUTED), new LayoutParams(0, -2, 1));
        boolean canEdit = selectedDate.equals(today) && mine;
        if (canEdit && meal != null) {
            TextView manage = style.compactButton("管理", false, () -> actions.manageMeal(kind, meal));
            manage.setContentDescription("管理" + slot + "打卡");
            heading.addView(manage, new LayoutParams(-2, dp(36)));
        }
        card.addView(heading, new LayoutParams(-1, dp(36)));
        if (meal == null) {
            TextView placeholder = canEdit ? style.compactButton("＋", false, () -> actions.manageMeal(kind, null))
                    : style.label("还没有打卡", 12, MUTED);
            placeholder.setGravity(Gravity.CENTER);
            if (canEdit) {
                placeholder.setTextSize(23);
                placeholder.setContentDescription("拍照记录" + slot);
                GradientDrawable dashed = new GradientDrawable();
                dashed.setCornerRadius(dp(11));
                dashed.setColor(0xFFFFF9F5);
                dashed.setStroke(dp(1), 0xFFC49BA9, dp(5), dp(4));
                placeholder.setBackground(new RippleDrawable(ColorStateList.valueOf(0x228E3456), dashed, null));
            }
            LayoutParams picture = new LayoutParams(-1, 0, 1);
            card.addView(placeholder, picture);
            return;
        }
        ImageView photo = image();
        photo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        photo.setContentDescription(name + "的" + slot + "照片");
        photo.setOnClickListener(view -> actions.openMealPhoto(meal));
        LayoutParams picture = new LayoutParams(-1, 0, 1);
        card.addView(photo, picture);
        JSONObject asset = meal.optJSONObject("photo");
        if (asset != null) actions.mealThumbnail(asset, image -> { if (image != null) photo.setImageBitmap(image); });
    }

    private JSONObject mealAt(String kind, boolean mine) {
        for (int index = 0; index < entries.length(); index++) {
            JSONObject candidate = entries.optJSONObject(index);
            if (candidate != null && selectedDate.toString().equals(candidate.optString("date"))
                    && kind.equals(candidate.optString("meal")) && mine == candidate.optBoolean("mine")) return candidate;
        }
        return null;
    }

    private ImageView image() {
        ImageView photo = new ImageView(getContext());
        photo.setScaleType(ImageView.ScaleType.CENTER_CROP);
        photo.setBackground(style.surface(0xFFF2DFE0, 11, 0));
        photo.setClipToOutline(true);
        return photo;
    }

    private LayoutParams half(boolean right) {
        LayoutParams params = new LayoutParams(0, -2, 1);
        if (right) params.leftMargin = dp(8);
        return params;
    }

    private void add(LinearLayout parent, View child, int margin) { style.add(parent, child, margin); }
    private int dp(int units) { return style.dp(units); }

    private final class FileAdapter extends BaseAdapter {
        private List<VaultPhoto> photos = Collections.emptyList();

        @Override public int getCount() { return photos.size(); }
        @Override public VaultPhoto getItem(int position) { return photos.get(position); }
        @Override public long getItemId(int position) { return getItem(position).id.hashCode(); }
        @Override public View getView(int position, View reused, ViewGroup parent) {
            VaultPhoto photo = getItem(position);
            FrameLayout tile = reused instanceof FrameLayout ? (FrameLayout) reused : vaultTile();
            ImageView picture = (ImageView) tile.getChildAt(0);
            TextView label = (TextView) tile.getChildAt(1);
            tile.setTag(photo);
            String state = photo.cloud == null ? "仅本机" : photo.mine() ? "已云端备份" : "对方分享的";
            tile.setContentDescription("私密照片 " + (position + 1) + "，" + state);
            label.setText(state);
            picture.setImageDrawable(null);
            tile.setLayoutParams(new android.widget.AbsListView.LayoutParams(-1, dp(105)));
            actions.privateThumbnail(photo, bitmap -> {
                if (bitmap != null && photo == tile.getTag()) picture.setImageBitmap(bitmap);
            });
            return tile;
        }

        private FrameLayout vaultTile() {
            FrameLayout tile = new FrameLayout(getContext());
            tile.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_YES);
            ImageView picture = image();
            picture.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
            tile.addView(picture, new FrameLayout.LayoutParams(-1, -1));
            TextView label = style.label("", 10, INK);
            label.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
            label.setBackground(style.surface(0xEEFFF8F1, 9, 0));
            label.setPadding(dp(5), dp(2), dp(5), dp(2));
            FrameLayout.LayoutParams badge = new FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM | Gravity.RIGHT);
            badge.setMargins(0, 0, dp(4), dp(4));
            tile.addView(label, badge);
            return tile;
        }
    }
}

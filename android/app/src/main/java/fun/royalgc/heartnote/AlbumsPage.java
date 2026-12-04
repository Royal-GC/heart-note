package fun.royalgc.heartnote;

import static fun.royalgc.heartnote.HeartStyle.CARD;
import static fun.royalgc.heartnote.HeartStyle.INK;
import static fun.royalgc.heartnote.HeartStyle.LINE;
import static fun.royalgc.heartnote.HeartStyle.MUTED;
import static fun.royalgc.heartnote.HeartStyle.PAPER;
import static fun.royalgc.heartnote.HeartStyle.WINE;

import android.app.DatePickerDialog;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Typeface;
import android.graphics.drawable.RippleDrawable;
import android.content.res.ColorStateList;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.FrameLayout;
import android.widget.GridView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.File;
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
        void privateThumbnail(File file, Consumer<Bitmap> result);
        void openPrivatePhoto(File file);
        void loadMealDate(LocalDate date);
        void manageMeal(String kind, JSONObject meal);
        void openMealPhoto(JSONObject meal);
        void mealThumbnail(JSONObject photo, Consumer<Bitmap> result);
    }

    static final int PRIVATE = 0;
    static final int MEALS = 1;
    private static final String[] SLOTS = {"breakfast", "lunch", "dinner"};
    private static final String[] SLOT_LABELS = {"早餐", "午餐", "晚餐"};
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("M月d日 EEEE", Locale.SIMPLIFIED_CHINESE);
    private final HeartStyle style;
    private final Actions actions;
    private final TextView[] tabs = new TextView[2];
    private final LinearLayout vault;
    private final LinearLayout meals;
    private final TextView privateEmpty;
    private final FileAdapter files = new FileAdapter();
    private final TextView dateButton;
    private final TextView tomorrow;
    private final TextView mealStatus;
    private final LinearLayout mealRows;
    private LocalDate today = LocalDate.now(ChatView.ANNIVERSARY_ZONE);
    private LocalDate selectedDate = today;
    private JSONArray entries = new JSONArray();
    private String mealNotice = "";
    private boolean paired;
    private int section;

    AlbumsPage(Context context, Actions actions, int initialSection) {
        super(context);
        style = new HeartStyle(context);
        this.actions = actions;
        setOrientation(VERTICAL);
        setBackgroundColor(PAPER);

        LinearLayout choices = new LinearLayout(context);
        choices.setPadding(dp(16), dp(5), dp(16), dp(5));
        String[] labels = {"私密相册", "吃饭打卡"};
        for (int index = 0; index < labels.length; index++) {
            int tab = index;
            tabs[index] = style.button(labels[index], false, () -> select(tab, true));
            choices.addView(tabs[index], half(index > 0));
        }
        addView(choices);

        FrameLayout body = new FrameLayout(context);
        addView(body, new LayoutParams(-1, 0, 1));
        vault = style.column();
        vault.setPadding(dp(16), dp(6), dp(16), dp(10));
        add(vault, style.label("照片只存在这台设备", 13, MUTED), 0);
        add(vault, style.button("添加照片", true, actions::pickPrivatePhoto), 0);
        FrameLayout listing = new FrameLayout(context);
        GridView grid = new GridView(context);
        grid.setNumColumns(3);
        grid.setHorizontalSpacing(dp(8));
        grid.setVerticalSpacing(dp(8));
        grid.setStretchMode(GridView.STRETCH_COLUMN_WIDTH);
        grid.setAdapter(files);
        grid.setOnItemClickListener((parent, item, position, id) -> actions.openPrivatePhoto(files.getItem(position)));
        listing.addView(grid, new FrameLayout.LayoutParams(-1, -1));
        privateEmpty = style.label("只有这台设备能看到相册里的照片。", 14, MUTED);
        privateEmpty.setGravity(Gravity.CENTER);
        listing.addView(privateEmpty, new FrameLayout.LayoutParams(-1, -1));
        LayoutParams listParams = new LayoutParams(-1, 0, 1);
        listParams.topMargin = dp(10);
        vault.addView(listing, listParams);
        body.addView(vault, new FrameLayout.LayoutParams(-1, -1));

        meals = style.column();
        meals.setPadding(dp(16), dp(6), dp(16), dp(10));
        LinearLayout calendar = new LinearLayout(context);
        TextView yesterday = style.button("‹", false, () -> setDate(selectedDate.minusDays(1)));
        yesterday.setContentDescription("前一天");
        calendar.addView(yesterday, new LayoutParams(dp(48), -2));
        dateButton = style.button("", false, this::chooseDate);
        LayoutParams dateParams = new LayoutParams(0, -2, 1);
        dateParams.setMargins(dp(6), 0, dp(6), 0);
        calendar.addView(dateButton, dateParams);
        tomorrow = style.button("›", false, () -> setDate(selectedDate.plusDays(1)));
        tomorrow.setContentDescription("后一天");
        calendar.addView(tomorrow, new LayoutParams(dp(48), -2));
        meals.addView(calendar);
        mealStatus = style.label("", 13, MUTED);
        mealStatus.setPadding(0, dp(5), 0, 0);
        meals.addView(mealStatus);
        ScrollView checkins = new ScrollView(context);
        checkins.setFillViewport(false);
        mealRows = style.column();
        checkins.addView(mealRows);
        meals.addView(checkins, new LayoutParams(-1, 0, 1));
        body.addView(meals, new FrameLayout.LayoutParams(-1, -1));

        select(initialSection == MEALS ? MEALS : PRIVATE, false);
    }

    int section() { return section; }
    LocalDate date() { return selectedDate; }

    boolean setPaired(boolean value) {
        if (paired == value) return false;
        paired = value;
        if (!value) entries = new JSONArray();
        showMeals("");
        return true;
    }

    void refresh() {
        if (section == PRIVATE) actions.listPrivatePhotos();
        else {
            LocalDate now = LocalDate.now(ChatView.ANNIVERSARY_ZONE);
            boolean followToday = selectedDate.equals(today);
            today = now;
            if (followToday) selectedDate = now;
            showMeals("");
            if (paired) actions.loadMealDate(selectedDate);
        }
    }

    private void select(int tab, boolean refresh) {
        section = tab;
        vault.setVisibility(tab == PRIVATE ? VISIBLE : GONE);
        meals.setVisibility(tab == MEALS ? VISIBLE : GONE);
        for (int index = 0; index < tabs.length; index++) {
            TextView choice = tabs[index];
            boolean active = index == tab;
            choice.setSelected(active);
            choice.setTextColor(active ? WINE : MUTED);
            choice.setBackground(new RippleDrawable(ColorStateList.valueOf(0x23942F51),
                    style.surface(active ? 0xFFF7E1E4 : CARD, 15, active ? 0 : LINE), null));
        }
        if (refresh) refresh();
    }

    void showPrivatePhotos(File[] photos) {
        files.photos = photos;
        files.notifyDataSetChanged();
        privateEmpty.setVisibility(photos.length == 0 ? VISIBLE : GONE);
    }

    void showMeals(LocalDate date, LocalDate serverToday, JSONArray items) {
        if (!date.equals(selectedDate)) return;
        JSONArray updated = items == null ? new JSONArray() : items;
        boolean changed = !today.equals(serverToday) || !entries.toString().equals(updated.toString());
        today = serverToday;
        entries = updated;
        if (changed || !mealNotice.isEmpty()) showMeals("");
    }

    void mealFeedback(String text) { showMeals(text); }

    private void setDate(LocalDate date) {
        if (date.isAfter(today) || date.isBefore(LocalDate.of(1970, 1, 1)) || date.equals(selectedDate)) return;
        selectedDate = date;
        entries = new JSONArray();
        showMeals("");
        if (paired) actions.loadMealDate(date);
    }

    private void chooseDate() {
        DatePickerDialog picker = new DatePickerDialog(getContext(),
                (view, year, zeroMonth, day) -> setDate(LocalDate.of(year, zeroMonth + 1, day)),
                selectedDate.getYear(), selectedDate.getMonthValue() - 1, selectedDate.getDayOfMonth());
        picker.setTitle("选择打卡日期");
        java.time.ZoneId zone = java.time.ZoneId.systemDefault();
        picker.getDatePicker().setMinDate(LocalDate.of(1970, 1, 1).atStartOfDay(zone).toInstant().toEpochMilli());
        picker.getDatePicker().setMaxDate(today.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli() - 1);
        picker.show();
    }

    private void showMeals(String feedback) {
        mealNotice = feedback;
        dateButton.setText((today.equals(selectedDate) ? "今天 · " : selectedDate.getYear() == today.getYear() ? "" : selectedDate.getYear() + "年 ")
                + selectedDate.format(DATE));
        boolean earlier = selectedDate.isBefore(today);
        tomorrow.setEnabled(earlier);
        tomorrow.setAlpha(earlier ? 1 : 0.55f);
        String status = paired ? feedback : "配对后就能看到两个人的吃饭打卡。";
        mealStatus.setText(status);
        mealStatus.setVisibility(status.isEmpty() ? GONE : VISIBLE);
        mealRows.removeAllViews();
        if (!paired) return;
        for (int index = 0; index < SLOTS.length; index++) {
            String kind = SLOTS[index];
            TextView label = style.label(SLOT_LABELS[index], 17, INK);
            label.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
            add(mealRows, label, 10);
            LinearLayout pair = new LinearLayout(getContext());
            pair.addView(mealCard(kind, true), half(false));
            pair.addView(mealCard(kind, false), half(true));
            add(mealRows, pair, 5);
        }
    }

    private LinearLayout mealCard(String kind, boolean mine) {
        LinearLayout card = style.column();
        card.setBackground(style.surface(CARD, 15, LINE));
        card.setPadding(dp(8), dp(7), dp(8), dp(8));
        TextView owner = style.label(mine ? "我" : "对方", 13, MUTED);
        add(card, owner, 0);
        JSONObject meal = mealAt(kind, mine);
        if (meal == null) {
            if (mine && selectedDate.equals(today)) add(card, style.button("拍照打卡", false, () -> actions.manageMeal(kind, null)), 5);
            else add(card, style.label("还没有打卡", 13, MUTED), 8);
            return card;
        }
        ImageView photo = image();
        photo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        photo.setContentDescription((mine ? "我的" : "对方的") + "餐食照片");
        photo.setOnClickListener(view -> actions.openMealPhoto(meal));
        LayoutParams picture = new LayoutParams(-1, dp(100));
        picture.topMargin = dp(5);
        card.addView(photo, picture);
        JSONObject asset = meal.optJSONObject("photo");
        if (asset != null) actions.mealThumbnail(asset, image -> { if (image != null) photo.setImageBitmap(image); });
        if (mine) add(card, style.button("管理打卡", false, () -> actions.manageMeal(kind, meal)), 4);
        return card;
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
        private File[] photos = new File[0];

        @Override public int getCount() { return photos.length; }
        @Override public File getItem(int position) { return photos[position]; }
        @Override public long getItemId(int position) { return photos[position].getName().hashCode(); }
        @Override public View getView(int position, View reused, ViewGroup parent) {
            File file = getItem(position);
            ImageView tile = reused instanceof ImageView ? (ImageView) reused : image();
            tile.setTag(file);
            tile.setContentDescription("私密照片 " + (position + 1));
            tile.setImageDrawable(null);
            tile.setLayoutParams(new android.widget.AbsListView.LayoutParams(-1, dp(105)));
            actions.privateThumbnail(file, bitmap -> {
                if (bitmap != null && file.equals(tile.getTag())) tile.setImageBitmap(bitmap);
            });
            return tile;
        }
    }
}

package fun.royalgc.heartnote;

import static fun.royalgc.heartnote.HeartStyle.BLUSH;
import static fun.royalgc.heartnote.HeartStyle.CARD;
import static fun.royalgc.heartnote.HeartStyle.INK;
import static fun.royalgc.heartnote.HeartStyle.LAVENDER;
import static fun.royalgc.heartnote.HeartStyle.LINE;
import static fun.royalgc.heartnote.HeartStyle.MUTED;
import static fun.royalgc.heartnote.HeartStyle.PAPER;
import static fun.royalgc.heartnote.HeartStyle.WINE;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DatePickerDialog;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.ClipData;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Bitmap;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.net.Uri;
import android.provider.MediaStore;
import android.text.InputFilter;
import android.text.InputType;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.RelativeSizeSpan;
import android.text.style.StyleSpan;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.WindowManager;
import android.view.WindowInsets;
import android.view.WindowInsetsAnimation;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public final class MainActivity extends Activity implements ChatView.Actions, AlbumsPage.Actions {
    static volatile boolean visible;
    static final String SELF_NAME = "萱萱";
    static final String PEER_NAME = "超超";
    private static final String DRAFT = "chat-draft";
    private static final String DRAFT_QUOTE = "chat-draft-quote";
    private static final int PICK_PHOTO = 46;
    private static final int SAVE_PHOTO = 47;
    private static final int PICK_WALLPAPER = 48;
    private static final int REQUEST_MIC = 49;
    private static final int PICK_PRIVATE = 50;
    private static final int SAVE_PRIVATE = 51;
    private static final int PICK_MEAL = 52;
    private static final int TAKE_MEAL = 53;
    private static final int SAVE_MEAL = 54;
    private static final int PICK_COVER = 55;
    private static final String SETTINGS_TOP = "settings-offset-v1";
    private static final int VOICE_LIMIT = 2 * 1024 * 1024;
    private static final int TAB_CHAT = 0;
    private static final int TAB_PHOTOS = 1;
    private static final int TAB_HOME = 2;
    private static final int TAB_LOCATION = 3;
    private static final int TAB_SETTINGS = 4;
    private static final int[] WALL_COLORS = {PAPER, 0xFFFFE9EE, 0xFFF2ECFA, 0xFFE9F4ED, 0xFFEBF4FF, 0xFFF8ECDD};
    private static final String[] WALL_NAMES = {"奶油白", "莓果粉", "浅薰衣草", "薄荷绿", "晴空蓝", "暖杏色"};
    static final String OPEN_CHAT = "open-chat";
    private static final String NOTIFICATION_ASKED = "notification-permission-asked";

    private final HeartStyle style = new HeartStyle(this);
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService reads = Executors.newSingleThreadExecutor();
    private final ExecutorService writes = Executors.newSingleThreadExecutor();
    private final ExecutorService pages = Executors.newSingleThreadExecutor();
    private final ExecutorService states = Executors.newSingleThreadExecutor();
    private final ExecutorService photos = Executors.newFixedThreadPool(2);
    private final ExecutorService vault = Executors.newSingleThreadExecutor();
    private static final String PRIVATE_IMAGE = "[0-9a-f-]{36}\\.(?:jpg|png|webp|gif)";
    private final HashMap<String, JSONObject> cloudPhotos = new HashMap<>();
    private final HashMap<String, File> localPhotos = new HashMap<>();
    private long vaultOlder;
    private int vaultRequest;
    private boolean vaultLoading;
    private boolean vaultImporting;
    private String pickerAlbum;
    private final android.util.LruCache<String, Bitmap> thumbnails = new android.util.LruCache<String, Bitmap>(8 * 1024 * 1024) {
        @Override protected int sizeOf(String key, Bitmap value) { return value.getByteCount(); }
    };
    private final HashMap<String, ArrayList<Consumer<Bitmap>>> loadingPhotos = new HashMap<>();
    private final HashSet<Long> retractedRows = new HashSet<>();
    private final TreeMap<Long, JSONObject> history = new TreeMap<>();
    private SharedPreferences prefs;
    private HeartPhotoCache photoCache;
    private volatile String token = "";
    private String invite = "";
    private long cursor;
    private boolean resumed;
    private boolean paired;
    private int memberRole;
    private boolean busy;
    private boolean loading = true;
    private boolean initialHistory = true;
    private int screenGeneration;
    private String pendingId;
    private final HashMap<String, String> pendingQuickNotes = new HashMap<>();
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
    private long retractionVersion;
    private long appliedRetractionVersion;
    private boolean fetchingRetractions;
    private AlertDialog photoViewer;
    private AlertDialog albumViewer;
    private long viewedPhotoSeq;
    private JSONObject photoToSave;
    private HeartPhotos.Image photoToSaveBytes;
    private FrameLayout pagesHost;
    private View conversationPage;
    private View settingsPage;
    private ScrollView settingsScroll;
    private TextView widgetInfo;
    private TextView coverChoose, coverRemove;
    private ImageView coverPreview;
    private boolean changingCover, settingsReady, goToAnniversary;
    private final SharedPreferences.OnSharedPreferenceChangeListener widgetUpdates = (preferences, key) -> {
        if (widgetInfo != null && key != null && key.startsWith("widget-")) {
            widgetInfo.setText(HeartWidgets.status(this));
            showCover();
        }
    };
    private AlbumsPage albums;
    private HomePage homePage;
    private LocationPage locationPage;
    private int albumSection = AlbumsPage.MEALS;
    private TextView anniversaryDays;
    private TextView anniversaryValue;
    private TextView anniversaryEdit;
    private final TextView[] tabs = new TextView[5];
    private TextView chatBadge;
    private int chatUnread;
    private int selectedTab;
    private Bitmap customWallpaper;
    private File privatePhotoToSave;
    private JSONObject privateCloudToSave;
    private JSONObject mealPhotoToSave;
    private Uri mealCameraOutput;
    private String mealSlot;
    private String mealReplaceId;
    private LocalDate mealCaptureDate;
    private int mealRequest;
    private boolean mealSaving;
    private MediaRecorder recorder;
    private java.io.File recordingFile;
    private long recordingStart;
    private java.io.File voiceDraftFile;
    private long voiceDraftDuration;
    private MediaPlayer previewPlayer;
    private MediaPlayer player;
    private long playingSequence;
    private int playRequest;
    private final Runnable recordingLimit = () -> finishRecording(true);
    private final Runnable submitRead = this::saveRead;
    private final Runnable stopTyping = this::stopTypingNow;
    private final Runnable sendTyping = this::updateTyping;
    private final Runnable refresh = this::poll;
    private final Runnable refreshMeals = this::refreshMeals;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        prefs = HeartApi.settings(this);
        prefs.registerOnSharedPreferenceChangeListener(widgetUpdates);
        token = prefs.getString(HeartApi.TOKEN, "");
        photoCache = HeartPhotoCache.from(this);
        photoCache.useSession(token);
        draft = prefs.getString(DRAFT, "");
        try {
            quote = new JSONObject(prefs.getString(DRAFT_QUOTE, ""));
        } catch (JSONException empty) {
            quote = null;
        }
        BellService.channels(this);
        if (state != null) {
            selectedTab = state.getInt("selected-tab", TAB_CHAT);
            albumSection = state.getInt("album-section", AlbumsPage.MEALS);
            pickerAlbum = state.getString("private-picker-album");
            String privateFile = state.getString("private-photo-to-save");
            if (privateFile != null && privateFile.matches("[0-9a-f-]{36}\\.[a-z]+")) {
                privatePhotoToSave = new File(privateAlbumDir(token), privateFile);
            }
            try {
                privateCloudToSave = new JSONObject(state.getString("private-cloud-to-save", ""));
            } catch (JSONException ignored) {}
            String cameraOutput = state.getString("meal-camera-output");
            if (cameraOutput != null) mealCameraOutput = Uri.parse(cameraOutput);
            mealSlot = state.getString("meal-slot");
            mealReplaceId = state.getString("meal-replace-id");
            String captureDate = state.getString("meal-capture-date");
            if (captureDate != null) mealCaptureDate = LocalDate.parse(captureDate);
            try {
                photoToSave = new JSONObject(state.getString("photo-to-save", ""));
            } catch (JSONException ignored) {}
            try {
                mealPhotoToSave = new JSONObject(state.getString("meal-photo-to-save", ""));
            } catch (JSONException ignored) {}
        }
        if (getIntent().getBooleanExtra(OPEN_CHAT, false)) selectedTab = TAB_CHAT;
        String widget = HeartWidgets.destination(getIntent());
        if (HeartWidgets.ANNIVERSARY.equals(widget)) {
            selectedTab = TAB_SETTINGS;
            goToAnniversary = true;
        } else if (HeartWidgets.HOME.equals(widget)) selectedTab = TAB_HOME;
        else if (HeartWidgets.LOCATION.equals(widget)) selectedTab = TAB_LOCATION;
        else if (HeartWidgets.MISS.equals(widget)) selectedTab = TAB_CHAT;
        ensureShell();
        render();
        if ("photo".equals(prefs.getString(HeartApi.WALLPAPER_MODE, ""))) loadWallpaper();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putInt("selected-tab", selectedTab);
        state.putInt("album-section", albums.section());
        if (pickerAlbum != null) state.putString("private-picker-album", pickerAlbum);
        if (privatePhotoToSave != null) state.putString("private-photo-to-save", privatePhotoToSave.getName());
        if (privateCloudToSave != null) state.putString("private-cloud-to-save", privateCloudToSave.toString());
        if (mealCameraOutput != null) state.putString("meal-camera-output", mealCameraOutput.toString());
        if (mealSlot != null) state.putString("meal-slot", mealSlot);
        if (mealReplaceId != null) state.putString("meal-replace-id", mealReplaceId);
        if (mealCaptureDate != null) state.putString("meal-capture-date", mealCaptureDate.toString());
        if (photoToSave != null) state.putString("photo-to-save", photoToSave.toString());
        if (mealPhotoToSave != null) state.putString("meal-photo-to-save", mealPhotoToSave.toString());
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        visible = selectedTab == TAB_CHAT && paired;
        if (canNotify() && prefs.getBoolean(HeartApi.BACKGROUND, false) && !token.isEmpty()) startBell();
        else if (BellService.isActive()) stopService(new Intent(this, BellService.class));
        offerBackgroundReminders();
        poll();
        if (retractionVersion > appliedRetractionVersion) reconcileRetractions();
        if (chat != null) chat.queueRead();
        refreshSettings();
        HeartWidgets.requestRefresh(this);
        if (selectedTab == TAB_PHOTOS) albums.refresh();
        homePage.setOpen(paired && selectedTab == TAB_HOME);
        updateLocationActivity();
    }

    @Override protected void onPause() {
        if (selectedTab == TAB_SETTINGS) rememberSettings();
        visible = false;
        resumed = false;
        screenGeneration++;
        main.removeCallbacks(refresh);
        main.removeCallbacks(refreshMeals);
        if (paired && selectedTab == TAB_HOME) HeartWidgets.afterChange(this);
        homePage.setOpen(false);
        updateLocationActivity();
        stopTypingNow();
        discardVoice();
        stopVoice();
        super.onPause();
    }

    @Override protected void onDestroy() {
        prefs.unregisterOnSharedPreferenceChangeListener(widgetUpdates);
        discardVoice();
        stopVoice();
        main.removeCallbacksAndMessages(null);
        reads.shutdownNow();
        pages.shutdownNow();
        photos.shutdownNow();
        vault.shutdown();
        homePage.destroy();
        locationPage.destroy();
        states.shutdown();
        writes.shutdown();
        super.onDestroy();
    }

    private void render() {
        if (paired) {
            if (chat == null) {
                chat = new ChatView(this, this, draft, quote);
                setConversationPage(chat);
                updateChatAppearance();
                showState();
                renderMessages(true, false);
            }
            return;
        }
        chat = null;
        albums.setPaired(false);
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(PAPER);
        scroll.setClipToPadding(false);
        LinearLayout content = column();
        content.setPadding(dp(23), dp(22), dp(23), dp(25));
        scroll.addView(content, new ScrollView.LayoutParams(-1, -2));
        setConversationPage(scroll);

        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        TextView brand = style.pageTitle("心上铃");
        top.addView(brand, new LinearLayout.LayoutParams(0, -2, 1));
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
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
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
        refreshAnniversary();
    }

    private void ensureShell() {
        LinearLayout shell = column();
        shell.setBackgroundColor(PAPER);
        pagesHost = new FrameLayout(this);
        shell.addView(pagesHost, new LinearLayout.LayoutParams(-1, 0, 1));
        View separator = new View(this);
        separator.setBackgroundColor(LINE);
        shell.addView(separator, new LinearLayout.LayoutParams(-1, dp(1)));
        LinearLayout navigation = new LinearLayout(this);
        navigation.setBackgroundColor(CARD);
        navigation.setPadding(dp(12), dp(5), dp(12), dp(5));
        String[] labels = {"聊天", "照片", "小家", "位置", "设置"};
        int[] icons = {R.drawable.hn_chat, R.drawable.hn_photos, R.drawable.hn_home, R.drawable.hn_location, R.drawable.hn_settings};
        for (int index = 0; index < labels.length; index++) {
            final int tab = index;
            TextView item = button(labels[index], false, () -> {
                if (tab == TAB_HOME && !paired) {
                    Toast.makeText(this, "配对后就能一起布置小家", Toast.LENGTH_SHORT).show();
                    selectTab(TAB_CHAT);
                } else selectTab(tab);
            });
            item.setTextSize(12);
            item.setMaxLines(1);
            item.setPadding(dp(3), dp(5), dp(3), dp(5));
            item.setCompoundDrawables(null, style.icon(icons[index], 24, MUTED), null, null);
            item.setCompoundDrawablePadding(dp(2));
            item.setMinHeight(dp(50));
            LinearLayout.LayoutParams cell = new LinearLayout.LayoutParams(0, -2, 1);
            if (index > 0) cell.leftMargin = dp(5);
            if (tab == TAB_CHAT) {
                item.setOnLongClickListener(v -> {
                    if (!paired) return false;
                    LinearLayout privacy = column();
                    privacy.setPadding(dp(16), dp(4), dp(16), dp(8));
                    add(privacy, settingSwitch("隐藏通知里的消息类型", HeartApi.PRIVATE_NOTIFY, false,
                            () -> BellService.refreshPrivacy(this)), 4);
                    new AlertDialog.Builder(this).setTitle("聊天通知").setView(privacy)
                            .setNeutralButton("系统设置", (dialog, which) -> openNotificationSettings())
                            .setNegativeButton("完成", null)
                            .setPositiveButton("后台收信", (dialog, which) -> notificationDialog()).show();
                    return true;
                });
                FrameLayout slot = new FrameLayout(this);
                slot.addView(item, new FrameLayout.LayoutParams(-1, -2));
                chatBadge = style.label("", 10, Color.WHITE);
                chatBadge.setGravity(Gravity.CENTER);
                chatBadge.setMinWidth(dp(17));
                chatBadge.setPadding(dp(4), 0, dp(4), 0);
                chatBadge.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
                chatBadge.setBackground(style.selection(WINE, 10, 0));
                chatBadge.setTranslationX(dp(23));
                chatBadge.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
                slot.addView(chatBadge, new FrameLayout.LayoutParams(-2, dp(17), Gravity.TOP | Gravity.CENTER_HORIZONTAL));
                navigation.addView(slot, cell);
            } else navigation.addView(item, cell);
            tabs[index] = item;
        }
        updateChatBadge(chatUnread);
        shell.addView(navigation);
        albums = new AlbumsPage(this, this, albumSection);
        pagesHost.addView(albums, new FrameLayout.LayoutParams(-1, -1));
        homePage = new HomePage(this, () -> token, () -> {
            selectTab(TAB_PHOTOS);
            albums.openMeals();
        });
        pagesHost.addView(homePage, new FrameLayout.LayoutParams(-1, -1));
        locationPage = new LocationPage(this);
        pagesHost.addView(locationPage, new FrameLayout.LayoutParams(-1, -1));
        settingsPage = makeSettingsPage();
        pagesHost.addView(settingsPage, new FrameLayout.LayoutParams(-1, -1));
        if (Build.VERSION.SDK_INT >= 30) followKeyboard(shell);
        setContentView(shell);
    }

    @android.annotation.TargetApi(30)
    private void followKeyboard(LinearLayout shell) {
        // Keep the entire shell at window size. Otherwise adjustResize delivers
        // the final height before the IME has even started to move.
        getWindow().setDecorFitsSystemWindows(false);
        class KeyboardMotion extends WindowInsetsAnimation.Callback implements View.OnApplyWindowInsetsListener {
            private WindowInsets target;
            private WindowInsetsAnimation motion;

            KeyboardMotion() { super(DISPATCH_MODE_STOP); }

            private void apply(WindowInsets insets) {
                android.graphics.Insets gap = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                shell.setPadding(gap.left, gap.top, gap.right, gap.bottom);
            }

            @Override public WindowInsets onApplyWindowInsets(View view, WindowInsets insets) {
                target = insets;
                if (motion == null) apply(insets);
                return WindowInsets.CONSUMED;
            }

            @Override public void onPrepare(WindowInsetsAnimation animation) {
                if ((animation.getTypeMask() & WindowInsets.Type.ime()) != 0) motion = animation;
            }

            @Override public WindowInsets onProgress(WindowInsets insets, java.util.List<WindowInsetsAnimation> running) {
                apply(insets);
                return insets;
            }

            @Override public void onEnd(WindowInsetsAnimation animation) {
                if (motion != animation) return;
                motion = null;
                if (target != null) apply(target);
            }
        }
        KeyboardMotion keyboard = new KeyboardMotion();
        shell.setOnApplyWindowInsetsListener(keyboard);
        shell.setWindowInsetsAnimationCallback(keyboard);
    }

    private void setConversationPage(View page) {
        if (conversationPage != null) pagesHost.removeView(conversationPage);
        conversationPage = page;
        pagesHost.addView(page, 0, new FrameLayout.LayoutParams(-1, -1));
        selectTab(selectedTab);
    }

    private void selectTab(int tab) {
        if (selectedTab == TAB_HOME && tab != TAB_HOME && homePage != null) {
            homePage.leave(() -> showSelectedTab(tab));
        } else showSelectedTab(tab);
    }

    private void showSelectedTab(int tab) {
        if (selectedTab == TAB_CHAT && tab != TAB_CHAT && chat != null) {
            View focus = getCurrentFocus();
            if (focus != null) focus.clearFocus();
            getSystemService(android.view.inputmethod.InputMethodManager.class)
                    .hideSoftInputFromWindow(chat.getWindowToken(), 0);
            stopTypingNow();
            discardVoice();
            stopVoice();
        }
        if (paired && selectedTab == TAB_HOME && tab != TAB_HOME) HeartWidgets.afterChange(this);
        if (selectedTab == TAB_SETTINGS && tab != TAB_SETTINGS) rememberSettings();
        boolean enteringSettings = tab == TAB_SETTINGS && (selectedTab != tab || !settingsReady || goToAnniversary);
        selectedTab = tab;
        if (conversationPage != null) conversationPage.setVisibility(tab == TAB_CHAT ? View.VISIBLE : View.GONE);
        albums.setVisibility(tab == TAB_PHOTOS ? View.VISIBLE : View.GONE);
        homePage.setVisibility(tab == TAB_HOME ? View.VISIBLE : View.GONE);
        homePage.setOpen(tab == TAB_HOME && resumed && paired);
        locationPage.setVisibility(tab == TAB_LOCATION ? View.VISIBLE : View.GONE);
        updateLocationActivity();
        settingsPage.setVisibility(tab == TAB_SETTINGS ? View.VISIBLE : View.GONE);
        if (enteringSettings) {
            boolean top = goToAnniversary;
            goToAnniversary = false;
            settingsScroll.post(() -> {
                if (selectedTab != TAB_SETTINGS) return;
                int offset = top ? 0 : prefs.getInt(SETTINGS_TOP, 0);
                settingsScroll.scrollTo(0, offset < 0 ? settingsScroll.getChildAt(0).getHeight() : offset);
                settingsReady = true;
            });
            if (paired) HeartWidgets.previewCover(this, false);
        }
        for (int index = 0; index < tabs.length; index++) {
            TextView item = tabs[index];
            boolean isSelected = tab == index;
            item.setSelected(isSelected);
            int tone = isSelected ? WINE : MUTED;
            item.setTextColor(tone);
            item.setCompoundDrawableTintList(ColorStateList.valueOf(tone));
            item.setBackground(style.selection(isSelected ? BLUSH : CARD, 15, 0));
        }
        visible = resumed && tab == TAB_CHAT && paired;
        if (tab == TAB_CHAT && chat != null) chat.queueRead();
        else if (tab == TAB_SETTINGS) refreshSettings();
        else if (tab == TAB_PHOTOS) albums.refresh();
        if (tab != TAB_PHOTOS) main.removeCallbacks(refreshMeals);
    }

    @Override public void onBackPressed() {
        if (selectedTab == TAB_CHAT) super.onBackPressed();
        else selectTab(TAB_CHAT);
    }

    private void updateLocationActivity() {
        locationPage.updateSession(paired ? token : "", resumed, selectedTab == TAB_LOCATION);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String widget = HeartWidgets.destination(intent);
        if (HeartWidgets.ANNIVERSARY.equals(widget)) {
            goToAnniversary = true;
            selectTab(TAB_SETTINGS);
        }
        else if (HeartWidgets.HOME.equals(widget)) selectTab(TAB_HOME);
        else if (HeartWidgets.LOCATION.equals(widget)) selectTab(TAB_LOCATION);
        else if (HeartWidgets.MISS.equals(widget)) selectTab(TAB_CHAT);
        if (intent.getBooleanExtra(OPEN_CHAT, false)) selectTab(TAB_CHAT);
    }

    private View makeAnniversaryCard() {
        LinearLayout card = column();
        card.setPadding(dp(18), dp(15), dp(18), dp(16));
        GradientDrawable background = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{0xFFFFF0E4, BLUSH, LAVENDER});
        background.setCornerRadius(dp(23));
        background.setStroke(dp(1), LINE);
        card.setBackground(background);

        LinearLayout heading = new LinearLayout(this);
        heading.setGravity(Gravity.CENTER_VERTICAL);
        heading.addView(style.sectionTitle("纪念日"), new LinearLayout.LayoutParams(0, -2, 1));
        ImageView heart = new ImageView(this);
        heart.setImageResource(R.drawable.bell);
        heart.setImageTintList(ColorStateList.valueOf(WINE));
        heart.setPadding(dp(9), dp(9), dp(9), dp(9));
        heart.setBackground(surface(0xB3FFFCF8, 18, 0));
        heart.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        heading.addView(heart, new LinearLayout.LayoutParams(dp(37), dp(37)));
        add(card, heading, 0);

        anniversaryDays = label("", 19, WINE);
        add(card, anniversaryDays, 3);
        anniversaryValue = label("", 14, MUTED);
        add(card, anniversaryValue, 4);
        anniversaryEdit = button("设置纪念日", false, this::editAnniversary);
        anniversaryEdit.setPadding(dp(15), dp(5), dp(15), dp(5));
        anniversaryEdit.setBackground(style.selection(CARD, 22, 0));
        LinearLayout.LayoutParams edit = new LinearLayout.LayoutParams(-2, -2);
        edit.topMargin = dp(12);
        card.addView(anniversaryEdit, edit);
        add(card, style.sectionTitle("纪念日合照"), 14);
        LinearLayout cover = new LinearLayout(this);
        cover.setGravity(Gravity.CENTER_VERTICAL);
        coverPreview = new ImageView(this);
        coverPreview.setClipToOutline(true);
        coverPreview.setBackground(surface(CARD, 12, 0));
        coverPreview.setScaleType(ImageView.ScaleType.FIT_CENTER);
        coverPreview.setContentDescription("我们的合照");
        cover.addView(coverPreview, new LinearLayout.LayoutParams(dp(65), dp(69)));
        coverChoose = button("选择照片", false, () -> openImagePicker(PICK_COVER));
        coverRemove = button("移除", false, () -> new AlertDialog.Builder(this)
                .setTitle("从两个人的纪念日卡片移除合照？")
                .setNegativeButton("取消", null)
                .setPositiveButton("移除合照", (dialog, which) -> saveCover(null)).show());
        for (TextView control : new TextView[]{coverChoose, coverRemove}) {
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, -2, control == coverChoose ? 1.45f : 1f);
            lp.leftMargin = dp(7);
            control.setPadding(dp(3), dp(6), dp(3), dp(6));
            cover.addView(control, lp);
        }
        add(card, cover, 8);
        add(card, label("两个人共用一张照片，任一方都可以更换或移除。", 12, MUTED), 6);
        showCover();
        return card;
    }

    private void showCover() {
        if (coverPreview == null) return;
        Bitmap picture = HeartWidgets.cover(this);
        coverPreview.setVisibility(picture == null ? View.GONE : View.VISIBLE);
        if (picture != null) {
            float factor = Math.min((float) dp(65) / picture.getWidth(), (float) dp(69) / picture.getHeight());
            android.view.ViewGroup.LayoutParams bounds = coverPreview.getLayoutParams();
            bounds.width = Math.max(1, Math.round(picture.getWidth() * factor));
            bounds.height = Math.max(1, Math.round(picture.getHeight() * factor));
            coverPreview.setLayoutParams(bounds);
        }
        coverPreview.setImageBitmap(picture);
        coverChoose.setText(changingCover ? "正在同步…" : picture == null ? "选择照片" : "更换照片");
        coverChoose.setEnabled(!changingCover);
        coverRemove.setVisibility(picture == null ? View.GONE : View.VISIBLE);
        coverRemove.setEnabled(!changingCover);
    }

    private String coverFailure(Exception problem, boolean uploading) {
        if (problem instanceof HeartApi.ApiException) {
            HeartApi.ApiException reply = (HeartApi.ApiException) problem;
            if ("invalid_cover".equals(reply.code)) return "照片格式无法识别，请换一张试试";
            switch (reply.status) {
                case 401: return "登录已失效，请先确认信箱的登录状态";
                case 403: return "请先完成两个人的配对，再设置合照";
                case 413: return "照片太大，请选择一张较小的照片";
                case 429: return "操作有点快，请稍等一下再试";
                default: return "服务暂时无法更新合照，请稍后再试（" + reply.status + "）";
            }
        }
        if (!uploading) return "无法读取这张照片，请确认原图已下载，或换一张试试";
        if (problem instanceof java.net.SocketTimeoutException) return "请求超时，请稍后再试";
        return "无法连接到信箱，请检查网络后重试";
    }

    private void saveCover(Uri uri) {
        if (changingCover || !paired || token.isEmpty()) return;
        String credential = token;
        changingCover = true;
        showCover();
        photos.execute(() -> {
            boolean uploading = false;
            try {
                JSONObject body = new JSONObject().put("jpeg", uri == null ? JSONObject.NULL : WidgetPictures.encodeCover(this, uri));
                uploading = true;
                HeartApi.request("/widget/cover", credential, body);
                main.post(() -> {
                    if (!activeSession(credential)) return;
                    changingCover = false;
                    showCover();
                    HeartWidgets.previewCover(this, true);
                    Toast.makeText(this, uri == null ? "已移除合照" : "合照已保存，桌面刷新后显示", Toast.LENGTH_SHORT).show();
                });
            } catch (Exception problem) {
                String message = coverFailure(problem, uploading);
                main.post(() -> {
                    if (!activeSession(credential)) return;
                    changingCover = false;
                    showCover();
                    Toast.makeText(this, message, Toast.LENGTH_LONG).show();
                });
            }
        });
    }

    private void refreshAnniversary() {
        if (anniversaryDays == null) return;
        if (anniversary == null) {
            anniversaryDays.setText("一起选个日子");
            anniversaryValue.setText(paired ? "设置后，对方也能看到。" : "配对后可以一起设置纪念日。");
        } else {
            long days = Math.max(1, ChronoUnit.DAYS.between(anniversary, LocalDate.now(ChatView.ANNIVERSARY_ZONE)) + 1);
            String prefix = "在一起的第 ";
            String count = Long.toString(days);
            SpannableString summary = new SpannableString(prefix + count + " 天");
            int countEnd = prefix.length() + count.length();
            summary.setSpan(new RelativeSizeSpan(1.85f), prefix.length(), countEnd, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            summary.setSpan(new StyleSpan(Typeface.BOLD), prefix.length(), countEnd, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            anniversaryDays.setText(summary);
            anniversaryValue.setText("从 " + anniversary.format(DateTimeFormatter.ofPattern("yyyy年M月d日", Locale.SIMPLIFIED_CHINESE)) + " 开始");
        }
        anniversaryEdit.setEnabled(paired);
        anniversaryEdit.setAlpha(paired ? 1 : 0.6f);
        anniversaryEdit.setText(anniversary == null ? "设置纪念日" : "修改纪念日");
    }

    private void poll() {
        if (!resumed || token.isEmpty()) return;
        main.removeCallbacks(refresh);
        int generation = ++screenGeneration;
        String credential = token;
        boolean checkRoom = !paired || memberRole == 0;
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
                        memberRole = room.optInt("role", memberRole);
                    }
                    if (redraw) render();
                    if (page != null) {
                        JSONArray items = page.optJSONArray("messages");
                        boolean changed = merge(items, true);
                        boolean firstPage = initialHistory;
                        if (firstPage) moreHistory = page.optBoolean("hasOlder", items != null && items.length() == 100);
                        initialHistory = false;
                        boolean stateChanged = applyState(page.optJSONObject("state"), items);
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

    private static boolean peerHeart(JSONObject message) {
        if (message == null || message.optBoolean("mine")) return false;
        String kind = message.optString("kind");
        return "miss".equals(kind) || ("note".equals(kind) && "想你了".equals(message.optString("text")));
    }

    private boolean merge(JSONArray items, boolean advance) {
        if (items == null) return false;
        boolean changed = false;
        for (int i = 0; i < items.length(); i++) {
            JSONObject message = items.optJSONObject(i);
            if (message == null) continue;
            long seq = message.optLong("seq");
            if (seq <= 0) continue;
            if (retractedRows.contains(seq) || "retracted".equals(message.optString("kind"))) {
                changed |= !retractedRows.contains(seq);
                retractInMemory(seq);
                message = tombstone(message);
            }
            JSONObject reply = message.optJSONObject("reply");
            if (reply != null && retractedRows.contains(reply.optLong("seq"))) message = redactReply(message, reply);
            JSONObject cached = history.get(seq);
            if (cached != null && cached.optBoolean("voiceRead") && "voice".equals(message.optString("kind"))) {
                try {
                    message.put("voiceRead", true);
                } catch (JSONException impossible) {
                    throw new IllegalStateException(impossible);
                }
            }
            JSONObject previous = history.put(seq, message);
            if (previous == null && advance && !initialHistory && peerHeart(message)) HeartWidgets.afterChange(this);
            changed |= previous == null || !previous.toString().equals(message.toString());
            if (advance) cursor = Math.max(cursor, seq);
        }
        return changed;
    }

    private void renderMessages(boolean bottom, boolean added) {
        if (chat != null) chat.renderMessages(history.values(), moreHistory, !initialHistory, bottom, added, peerRead);
    }

    private boolean applyState(JSONObject state) {
        return applyState(state, null);
    }

    private boolean applyState(JSONObject state, JSONArray messages) {
        BellService.syncInbox(this, token, state, messages);
        if (state == null || state.optLong("version") < roomVersion) return false;
        roomVersion = state.optLong("version");
        retractionVersion = Math.max(retractionVersion, state.optLong("retractionVersion"));
        reconcileRetractions();
        long updatedRead = state.optLong("peerRead");
        boolean readChanged = peerRead != updatedRead;
        peerRead = updatedRead;
        readSaved = Math.max(readSaved, state.optLong("ownRead"));
        updateChatBadge(Math.max(0, state.optInt("unread")));
        peerTyping = state.optBoolean("peerTyping");
        String date = state.isNull("anniversary") ? "" : state.optString("anniversary");
        LocalDate nextAnniversary = date.isEmpty() ? null : LocalDate.parse(date);
        if (!java.util.Objects.equals(anniversary, nextAnniversary)) HeartWidgets.afterChange(this);
        anniversary = nextAnniversary;
        return readChanged;
    }

    private void updateChatBadge(int unread) {
        chatUnread = unread;
        if (chatBadge == null) return;
        chatBadge.setText(unread > 99 ? "99+" : String.valueOf(unread));
        chatBadge.setVisibility(unread > 0 ? View.VISIBLE : View.GONE);
        tabs[TAB_CHAT].setContentDescription(unread > 0 ? "聊天，" + unread + " 条未读消息" : "聊天");
    }

    private void offerBackgroundReminders() {
        if (!resumed || !paired || initialHistory || prefs.contains(HeartApi.BACKGROUND)
                || prefs.getBoolean("offered-background-reminders", false)) return;
        prefs.edit().putBoolean("offered-background-reminders", true).apply();
        if (canNotify()) enableBell();
        else notificationDialog();
    }

    private void showState() {
        offerBackgroundReminders();
        refreshAnniversary();
        albums.setRole(memberRole);
        if (albums.setPaired(paired) && paired) {
            HeartWidgets.requestRefresh(this);
            if (selectedTab == TAB_PHOTOS) albums.refresh();
        }
        homePage.setOpen(paired && resumed && selectedTab == TAB_HOME);
        updateLocationActivity();
        if (chat == null) return;
        chat.showConnection("", peerTyping);
    }

    private static boolean unauthorized(Exception error) {
        return error instanceof HeartApi.ApiException && ((HeartApi.ApiException) error).status == 401;
    }

    private void expireSession() {
        stopTypingNow();
        stopService(new Intent(this, BellService.class));
        BellService.clearSession(this);
        prefs.edit().remove(HeartApi.TOKEN).remove(HeartApi.NOTIFIED).remove(DRAFT).remove(DRAFT_QUOTE).apply();
        HeartWidgets.clear(this);
        String expired = token;
        token = "";
        photoCache.useSession(token);
        photos.execute(() -> photoCache.clearInactiveSession(expired));
        invite = "";
        draft = "";
        quote = null;
        pendingId = null;
        pendingQuickNotes.clear();
        paired = false;
        memberRole = 0;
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
        updateChatBadge(0);
        history.clear();
        thumbnails.evictAll();
        loadingPhotos.clear();
        retractedRows.clear();
        retractionVersion = 0;
        appliedRetractionVersion = 0;
        fetchingRetractions = false;
        photoToSave = null;
        photoToSaveBytes = null;
        privatePhotoToSave = null;
        privateCloudToSave = null;
        cloudPhotos.clear();
        localPhotos.clear();
        vaultLoading = false;
        vaultImporting = false;
        pickerAlbum = null;
        albums.vaultProgress(false, "");
        vaultOlder = 0;
        vaultRequest++;
        albums.showPrivatePhotos(new ArrayList<>(), false, "正在打开本机相册…");
        if (albumViewer != null) albumViewer.dismiss();
        if (photoViewer != null) photoViewer.dismiss();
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
                    photoCache.useSession(token);
                    thumbnails.evictAll();
                    loadingPhotos.clear();
                    invite = response.optString("invite", "");
                    loading = false;
                    paired = !code.isEmpty();
                    memberRole = code.isEmpty() ? 1 : 2;
                    render();
                    poll();
                });
            } catch (Exception error) {
                error(error, "暂时无法配对，请检查网络后再试。");
            }
        });
    }

    @Override public void send(String kind) {
        sendMessage(kind, null);
    }

    @Override public void sendQuickNote(String text) {
        sendMessage("note", text);
    }

    private void sendMessage(String kind, String shortcut) {
        if (chat == null || sending || recorder != null) return;
        boolean note = "note".equals(kind);
        boolean quick = shortcut != null;
        String text = quick ? shortcut : note ? chat.draft().trim() : "";
        long replyTo = note && !quick && quote != null ? quote.optLong("seq") : 0;
        if (note && text.isEmpty()) return;
        if (text.codePointCount(0, text.length()) > 1000) {
            chat.showFeedback("每条消息最多写 1000 个字");
            return;
        }
        if (!quick && (pendingId == null || !kind.equals(pendingKind) || !text.equals(pendingText) || pendingReply != replyTo)) {
            pendingId = UUID.randomUUID().toString();
            pendingKind = kind;
            pendingText = text;
            pendingReply = replyTo;
        }
        sending = true;
        chat.setSending(true);
        if (!note || quick) chat.startShortcut(quick ? text : "想你了");
        chat.showFeedback(note && !quick ? "发送中…" : "");
        String id = quick ? pendingQuickNotes.computeIfAbsent(text, value -> UUID.randomUUID().toString()) : pendingId;
        String credential = token;
        writes.execute(() -> {
            try {
                JSONObject body = new JSONObject().put("id", id).put("kind", kind);
                if (note) body.put("text", text);
                if (quick) body.put("quick", true);
                if (replyTo > 0) body.put("replyTo", replyTo);
                JSONObject message = HeartApi.request("/messages", credential, body).getJSONObject("message");
                main.post(() -> {
                    sending = false;
                    if (!activeSession(credential)) return;
                    if (quick) pendingQuickNotes.remove(text);
                    else pendingId = null;
                    if (note && !quick) {
                        if (chat.draft().trim().equals(text)) {
                            chat.clearDraft();
                            draft = "";
                            stopTypingNow();
                        }
                        if (quote != null && quote.optLong("seq") == replyTo) clearQuote();
                        persistDraft();
                    }
                    merge(new JSONArray().put(message), false);
                    chat.setSending(false);
                    if (!note || quick) chat.finishShortcut(true);
                    chat.showFeedback("");
                    feedbackOnSend(!note || quick);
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
                    if (!note || quick) chat.finishShortcut(false);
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

    private void applyAppearance() {
        updateChatAppearance();
        renderMessages(false, false);
        refreshSettings();
    }

    private void updateChatAppearance() {
        if (chat == null) return;
        String mode = prefs.getString(HeartApi.WALLPAPER_MODE, "");
        chat.applyAppearance(chatFont(), wallpaperColor(mode), "photo".equals(mode) ? customWallpaper : null,
                chatSpacing(), wallpaperTransparency(mode));
    }

    private int chatFont() { return Math.max(12, Math.min(18, prefs.getInt(HeartApi.CHAT_FONT, 18))); }
    private int chatSpacing() { return Math.max(0, Math.min(5, prefs.getInt(HeartApi.CHAT_SPACING, 5))); }
    private int wallpaperTransparency(String mode) {
        return Math.max(0, Math.min(100, prefs.getInt(HeartApi.WALLPAPER_TRANSPARENCY, "photo".equals(mode) ? 63 : 0)));
    }

    private int wallpaperColor(String mode) {
        if ("color".equals(mode)) return prefs.getInt(HeartApi.WALLPAPER_COLOR, PAPER);
        if ("photo".equals(mode)) return PAPER;
        return WALL_COLORS[wallpaperPreset()];
    }

    private int wallpaperPreset() {
        return Math.max(0, Math.min(WALL_COLORS.length - 1, prefs.getInt(HeartApi.CHAT_BACKGROUND, 0)));
    }

    private void rememberSettings() {
        if (!settingsReady || settingsScroll == null || settingsScroll.getHeight() < 1) return;
        int top = settingsScroll.getScrollY();
        if (top > 0 && !settingsScroll.canScrollVertically(1)) top = -1;
        prefs.edit().putInt(SETTINGS_TOP, top).apply();
    }

    private View makeSettingsPage() {
        LinearLayout page = column();
        ScrollView scroll = new ScrollView(this);
        settingsScroll = scroll;
        LinearLayout options = column();
        options.setPadding(dp(16), 0, dp(16), dp(16));
        scroll.addView(options);

        LinearLayout heading = new LinearLayout(this);
        heading.setGravity(Gravity.CENTER_VERTICAL);
        heading.addView(style.pageTitle("设置"));
        LinearLayout.LayoutParams identity = new LinearLayout.LayoutParams(-2, -2);
        identity.leftMargin = dp(8);
        heading.addView(label("当前身份 · " + SELF_NAME, 12, MUTED), identity);
        heading.setPadding(dp(16), dp(9), dp(16), dp(4));
        page.addView(heading, new LinearLayout.LayoutParams(-1, -2));
        page.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        add(options, makeAnniversaryCard(), 9);
        LinearLayout widgets = settingsGroup("桌面小组件");
        widgetInfo = label(HeartWidgets.status(this), 13, MUTED);
        add(widgets, widgetInfo, 6);
        LinearLayout widgetButtons = new LinearLayout(this);
        TextView pin = button("添加桌面小组件", false, () -> HeartWidgets.offerPin(this));
        TextView reload = button("立即刷新", false, () -> {});
        reload.setOnClickListener(v -> {
            reload.setEnabled(false);
            reload.setText("同步中…");
            HeartWidgets.refreshFromSettings(this, result -> {
                if (isDestroyed() || isFinishing()) return;
                reload.setText("立即刷新");
                reload.setEnabled(true);
                widgetInfo.setText(HeartWidgets.status(this));
                if (resumed) Toast.makeText(this, result, Toast.LENGTH_SHORT).show();
            });
        });
        widgetButtons.addView(pin, new LinearLayout.LayoutParams(0, -2, 1.5f));
        LinearLayout.LayoutParams refreshLayout = new LinearLayout.LayoutParams(0, -2, 1);
        refreshLayout.leftMargin = dp(8);
        widgetButtons.addView(reload, refreshLayout);
        add(widgets, widgetButtons, 9);

        LinearLayout appearance = settingsGroup("聊天外观");
        add(appearance, settingSlider("聊天字号", HeartApi.CHAT_FONT, 12, 18, chatFont(), ""), 4);
        add(appearance, settingSlider("气泡上下间距", HeartApi.CHAT_SPACING, 0, 5, chatSpacing(), ""), 5);
        TextView background = button("", false, this::chooseWallpaper);
        background.setTag("background");
        add(appearance, background, 8);
        add(appearance, button("从相册选壁纸", false, () -> openImagePicker(PICK_WALLPAPER)), 7);
        add(appearance, settingSlider("壁纸透明度", HeartApi.WALLPAPER_TRANSPARENCY, 0, 100,
                wallpaperTransparency(prefs.getString(HeartApi.WALLPAPER_MODE, "")), "%"), 5);
        add(appearance, settingSwitch("发送时触感", HeartApi.HAPTICS, true, () -> {}), 4);
        add(options, appearance, 12);

        add(options, locationPage.settings(), 12);
        add(widgets, label("大号纪念日显示你们的合照。位置地图使用对方最近共享的大致位置，关闭共享后会在下次刷新时清除。", 12, MUTED), 8);
        add(options, widgets, 12);
        try {
            android.content.pm.PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
            TextView version = label("心上铃  ·  v" + info.versionName + "  (" + info.versionCode + ")", 13, MUTED);
            version.setGravity(Gravity.CENTER);
            add(options, version, 18);
        } catch (android.content.pm.PackageManager.NameNotFoundException ignored) {}

        return page;
    }

    private LinearLayout settingsGroup(String name) {
        LinearLayout group = column();
        group.setPadding(dp(14), dp(13), dp(14), dp(14));
        group.setBackground(surface(CARD, 20, LINE));
        add(group, style.sectionTitle(name), 0);
        return group;
    }

    private View settingSlider(String title, String key, int minimum, int maximum, int current, String units) {
        LinearLayout group = column();
        group.setPadding(dp(6), dp(6), dp(6), 0);
        TextView value = label(title + "  ·  " + current + units, 15, INK);
        value.setTag(key + ":value");
        value.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        add(group, value, 0);
        android.widget.SeekBar slider = new android.widget.SeekBar(this);
        slider.setMax(maximum - minimum);
        slider.setProgress(current - minimum);
        slider.setContentDescription(title);
        slider.setTag(key);
        slider.setMinimumHeight(dp(44));
        slider.setOnSeekBarChangeListener(new android.widget.SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(android.widget.SeekBar view, int progress, boolean fromUser) {
                if (!fromUser) return;
                int next = progress + minimum;
                prefs.edit().putInt(key, next).apply();
                value.setText(title + "  ·  " + next + units);
                applyAppearance();
            }
            @Override public void onStartTrackingTouch(android.widget.SeekBar view) {}
            @Override public void onStopTrackingTouch(android.widget.SeekBar view) {}
        });
        group.addView(slider);
        return group;
    }

    private android.widget.Switch settingSwitch(String title, String key, boolean defaultValue, Runnable changed) {
        android.widget.Switch toggle = new android.widget.Switch(this);
        toggle.setText(title);
        toggle.setTextColor(INK);
        toggle.setTextSize(15);
        toggle.setMinHeight(dp(48));
        toggle.setChecked(prefs.getBoolean(key, defaultValue));
        toggle.setOnCheckedChangeListener((button, value) -> {
            prefs.edit().putBoolean(key, value).apply();
            changed.run();
        });
        return toggle;
    }

    private void refreshSettings() {
        if (settingsPage == null) return;
        if (widgetInfo != null) widgetInfo.setText(HeartWidgets.status(this));
        TextView background = settingsPage.findViewWithTag("background");
        showCover();
        String mode = prefs.getString(HeartApi.WALLPAPER_MODE, "");
        android.widget.SeekBar wallpaperSlider = settingsPage.findViewWithTag(HeartApi.WALLPAPER_TRANSPARENCY);
        TextView wallpaperValue = settingsPage.findViewWithTag(HeartApi.WALLPAPER_TRANSPARENCY + ":value");
        int transparency = wallpaperTransparency(mode);
        if (wallpaperSlider != null) wallpaperSlider.setProgress(transparency);
        if (wallpaperValue != null) wallpaperValue.setText("壁纸透明度  ·  " + transparency + "%");
        String choice = "photo".equals(mode) ? "自选照片" : "color".equals(mode) ? colorHex(wallpaperColor(mode)) : WALL_NAMES[wallpaperPreset()];
        if (background != null) background.setText("聊天背景  ·  " + choice);
    }

    private void chooseWallpaper() {
        new AlertDialog.Builder(this).setTitle("聊天背景")
                .setItems(new String[]{"选择预设", "自选颜色", "自选照片"}, (dialog, option) -> {
                    if (option == 0) {
                        new AlertDialog.Builder(this).setTitle("预设背景").setSingleChoiceItems(WALL_NAMES, wallpaperPreset(),
                                (presets, selected) -> {
                                    prefs.edit().putString(HeartApi.WALLPAPER_MODE, "preset")
                                            .putInt(HeartApi.CHAT_BACKGROUND, selected).apply();
                                    applyAppearance();
                                    presets.dismiss();
                                }).show();
                    } else if (option == 1) chooseWallpaperColor();
                    else openImagePicker(PICK_WALLPAPER);
                }).show();
    }

    private static String colorHex(int color) {
        return String.format(Locale.ROOT, "#%06X", color & 0x00FFFFFF);
    }

    private static Integer parseColor(String value) {
        String text = value.trim();
        if (!text.matches("#?[0-9a-fA-F]{6}")) return null;
        return Color.parseColor(text.charAt(0) == '#' ? text : "#" + text);
    }

    private void chooseWallpaperColor() {
        int current = prefs.getInt(HeartApi.WALLPAPER_COLOR, wallpaperColor(prefs.getString(HeartApi.WALLPAPER_MODE, "")));
        LinearLayout content = column();
        content.setPadding(dp(20), dp(8), dp(20), dp(7));
        View preview = new View(this);
        preview.setBackground(surface(current, 12, LINE));
        content.addView(preview, new LinearLayout.LayoutParams(-1, dp(48)));
        EditText hex = new EditText(this);
        hex.setSingleLine(true);
        hex.setContentDescription("十六进制颜色");
        hex.setText(colorHex(current));
        hex.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        hex.setFilters(new InputFilter[]{new InputFilter.LengthFilter(7)});
        add(content, hex, 5);
        android.widget.SeekBar[] sliders = new android.widget.SeekBar[3];
        int[] parts = {Color.red(current), Color.green(current), Color.blue(current)};
        String[] names = {"红", "绿", "蓝"};
        boolean[] syncing = {false};
        for (int i = 0; i < sliders.length; i++) {
            android.widget.SeekBar slider = new android.widget.SeekBar(this);
            slider.setMax(255);
            slider.setProgress(parts[i]);
            slider.setContentDescription(names[i]);
            sliders[i] = slider;
            add(content, label(names[i], 12, MUTED), 4);
            content.addView(slider);
        }
        for (android.widget.SeekBar slider : sliders) {
            slider.setOnSeekBarChangeListener(new android.widget.SeekBar.OnSeekBarChangeListener() {
                @Override public void onProgressChanged(android.widget.SeekBar view, int progress, boolean fromUser) {
                    if (!fromUser) return;
                    int color = Color.rgb(sliders[0].getProgress(), sliders[1].getProgress(), sliders[2].getProgress());
                    syncing[0] = true;
                    hex.setText(colorHex(color));
                    syncing[0] = false;
                    preview.setBackground(surface(color, 12, LINE));
                }
                @Override public void onStartTrackingTouch(android.widget.SeekBar view) {}
                @Override public void onStopTrackingTouch(android.widget.SeekBar view) {}
            });
        }
        hex.addTextChangedListener(new android.text.TextWatcher() {
            @Override public void beforeTextChanged(CharSequence text, int start, int count, int after) {}
            @Override public void afterTextChanged(android.text.Editable text) {}
            @Override public void onTextChanged(CharSequence value, int start, int before, int count) {
                Integer color = syncing[0] ? null : parseColor(value.toString());
                if (color == null) return;
                sliders[0].setProgress(Color.red(color));
                sliders[1].setProgress(Color.green(color));
                sliders[2].setProgress(Color.blue(color));
                preview.setBackground(surface(color, 12, LINE));
            }
        });
        content.setFocusableInTouchMode(true);
        content.requestFocus();
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle("自选颜色").setView(content)
                .setNegativeButton("取消", null).setPositiveButton("使用", null).create();
        dialog.show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(view -> {
            Integer color = parseColor(hex.getText().toString());
            if (color == null) {
                hex.setError("请输入 6 位十六进制颜色");
                return;
            }
            prefs.edit().putString(HeartApi.WALLPAPER_MODE, "color").putInt(HeartApi.WALLPAPER_COLOR, color).apply();
            applyAppearance();
            dialog.dismiss();
        });
    }

    private android.util.AtomicFile wallpaperFile() {
        return new android.util.AtomicFile(new java.io.File(getFilesDir(), "chat-wallpaper.jpg"));
    }

    private void loadWallpaper() {
        photos.execute(() -> {
            try (java.io.FileInputStream file = wallpaperFile().openRead()) {
                Bitmap image = android.graphics.BitmapFactory.decodeStream(file);
                main.post(() -> {
                    if (!isDestroyed() && "photo".equals(prefs.getString(HeartApi.WALLPAPER_MODE, ""))) {
                        customWallpaper = image;
                        applyAppearance();
                    }
                });
            } catch (java.io.IOException ignored) {
                // A missing local wallpaper is displayed against the default cream surface.
            }
        });
    }

    private void saveWallpaper(Uri uri) {
        photos.execute(() -> {
            android.util.AtomicFile file = wallpaperFile();
            java.io.FileOutputStream output = null;
            try {
                Bitmap bitmap = HeartPhotos.decodeForDisplay(getContentResolver(), uri, 1280);
                output = file.startWrite();
                if (!bitmap.compress(Bitmap.CompressFormat.JPEG, 84, output)) throw new java.io.IOException("Wallpaper encoding failed");
                file.finishWrite(output);
                output = null;
                main.post(() -> {
                    if (isDestroyed()) return;
                    customWallpaper = bitmap;
                    prefs.edit().putString(HeartApi.WALLPAPER_MODE, "photo").apply();
                    applyAppearance();
                    selectTab(TAB_CHAT);
                });
            } catch (Exception error) {
                if (output != null) file.failWrite(output);
                main.post(() -> Toast.makeText(this, "读不到这张背景照片，请换一张", Toast.LENGTH_SHORT).show());
            }
        });
    }

    private void feedbackOnSend(boolean emphasize) {
        if (prefs.getBoolean(HeartApi.HAPTICS, true)) {
            chat.performHapticFeedback(emphasize ? HapticFeedbackConstants.LONG_PRESS : HapticFeedbackConstants.CLOCK_TICK);
        }
    }

    @Override public void choosePhoto() {
        if (chat == null || sending || recorder != null) return;
        showPhotoSources(PICK_PHOTO);
    }

    private void showPhotoSources(int request) {
        new AlertDialog.Builder(this).setTitle(request == PICK_WALLPAPER ? "选择背景照片" : "选择照片")
                .setItems(new String[]{"从相册选", "从文件选"}, (dialog, option) -> {
                    if (option == 0) openImagePicker(request);
                    else openDocument(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), request);
                }).show();
    }

    private void openImagePicker(int request) {
        if (Build.VERSION.SDK_INT >= 33) {
            Intent picker = new Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*");
            if (request == PICK_PRIVATE) picker.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, MediaStore.getPickImagesMaxLimit());
            try {
                startActivityForResult(picker, request);
                return;
            } catch (android.content.ActivityNotFoundException ignored) {
                // The document picker also works on Android builds without the photo picker.
            }
        }
        Intent documents = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
        if (request == PICK_PRIVATE) documents.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        openDocument(documents, request);
    }

    private void openDocument(Intent intent, int request) {
        try {
            startActivityForResult(intent, request);
        } catch (android.content.ActivityNotFoundException unavailable) {
            Toast.makeText(this, "这部手机暂时没有可用的文件选择器", Toast.LENGTH_SHORT).show();
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = data == null ? null : data.getData();
        if (request == PICK_COVER && result == RESULT_OK && uri != null) {
            saveCover(uri);
        } else if (request == PICK_WALLPAPER && result == RESULT_OK && uri != null) {
            saveWallpaper(uri);
        } else if (request == PICK_PHOTO && result == RESULT_OK && uri != null && chat != null) {
            sendPhoto(uri);
        } else if (request == PICK_PRIVATE) {
            boolean sameAlbum = privateAlbumDir(token).getName().equals(pickerAlbum);
            pickerAlbum = null;
            if (result != RESULT_OK || data == null || !sameAlbum) return;
            java.util.LinkedHashSet<Uri> picked = new java.util.LinkedHashSet<>();
            android.content.ClipData clip = data.getClipData();
            if (clip != null) for (int i = 0; i < clip.getItemCount(); i++) {
                Uri item = clip.getItemAt(i).getUri();
                if (item != null) picked.add(item);
            }
            if (uri != null) picked.add(uri);
            if (!picked.isEmpty()) runVaultBatch(new ArrayList<>(picked));
        } else if (request == SAVE_PRIVATE) {
            File file = privatePhotoToSave;
            JSONObject cloud = privateCloudToSave;
            String credential = token;
            privatePhotoToSave = null;
            privateCloudToSave = null;
            if (result == RESULT_OK && uri != null && (file != null || cloud != null)) {
                saveAlbumImage(uri, () -> readPrivatePhoto(file, cloud, credential));
            }
        } else if (request == PICK_MEAL || request == TAKE_MEAL) {
            acceptMealPhoto(request, result, uri, data);
        } else if (request == SAVE_MEAL) {
            JSONObject photo = mealPhotoToSave;
            mealPhotoToSave = null;
            String credential = token;
            if (photo != null && result == RESULT_OK && uri != null) saveAlbumImage(uri, () -> photoCache.load(photo, credential));
        } else if (request == SAVE_PHOTO) {
            JSONObject message = photoToSave;
            HeartPhotos.Image bytes = photoToSaveBytes;
            photoToSave = null;
            photoToSaveBytes = null;
            if (result == RESULT_OK && uri != null && message != null) savePhoto(uri, message, bytes);
        }
    }

    @Override public void pickPrivatePhoto() {
        if (vaultImporting) return;
        pickerAlbum = privateAlbumDir(token).getName();
        openImagePicker(PICK_PRIVATE);
    }

    private File privateAlbumDir(String credential) {
        File legacy = new File(getNoBackupFilesDir(), "private-album");
        if (credential.isEmpty()) return legacy;
        return new File(legacy, HeartPhotoCache.storageKey(credential));
    }

    private void claimLegacyAlbum(String credential, File directory) throws IOException {
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("Cannot open private album");
        if (credential.isEmpty()) return;
        String claim = prefs.getString("private-album-owner", "");
        if (claim.isEmpty()) {
            claim = directory.getName();
            if (!prefs.edit().putString("private-album-owner", claim).commit()) throw new IOException("Cannot claim local album");
        }
        if (!directory.getName().equals(claim)) return;
        File[] previous = directory.getParentFile().listFiles((dir, name) -> name.matches(PRIVATE_IMAGE));
        if (previous == null) return;
        for (File file : previous) {
            File target = new File(directory, file.getName());
            if (!target.exists() && !file.renameTo(target)) throw new IOException("Cannot migrate local photo");
        }
    }

    private static String privatePhotoId(File file) {
        return file.getName().substring(0, 36);
    }

    private static File vaultMarker(File file, String state) {
        return new File(file.getParentFile(), privatePhotoId(file) + "." + state);
    }

    private File[] scanVault(String credential) throws IOException {
        File directory = privateAlbumDir(credential);
        claimLegacyAlbum(credential, directory);
        File[] files = directory.listFiles((dir, name) -> name.matches(PRIVATE_IMAGE));
        return files == null ? new File[0] : files;
    }

    @Override public void listPrivatePhotos() {
        loadPrivatePage(0);
    }

    @Override public void olderPrivatePhotos() {
        if (vaultOlder > 0) loadPrivatePage(vaultOlder);
    }

    private void loadPrivatePage(long before) {
        if (vaultLoading || vaultImporting) return;
        vaultLoading = true;
        String credential = token;
        int request = ++vaultRequest;
        vault.execute(() -> {
            File[] local = new File[0];
            JSONObject remote = null;
            String problem = null;
            try {
                local = scanVault(credential);
                if (before == 0) {
                    File[] onDevice = local;
                    main.post(() -> {
                        if (isDestroyed() || request != vaultRequest || !credential.equals(token)) return;
                        showLocalPhotos(onDevice);
                        renderPrivatePhotos(credential.isEmpty() ? null : "正在同步云端相册…");
                    });
                }
                if (!credential.isEmpty()) {
                    if (before == 0) {
                        for (File file : local) {
                            if (!credential.equals(token)) return;
                            if (!vaultMarker(file, "pending").exists()) continue;
                            try {
                                backUpPhoto(file, credential);
                            } catch (Exception error) {
                                problem = HeartApi.explain(error, "有本机照片尚未备份。稍后可重新同步。");
                                if (pauseVaultUploads(error)) break;
                            }
                        }
                    }
                    remote = HeartApi.request(before > 0 ? "/vault?before=" + before : "/vault", credential, null);
                }
            } catch (Exception error) {
                problem = HeartApi.explain(error, "暂时无法同步云端。仍可打开本机照片。");
            }
            File[] files = local;
            JSONObject response = remote;
            String message = problem;
            main.post(() -> {
                if (isDestroyed() || request != vaultRequest || !credential.equals(token)) return;
                vaultLoading = false;
                showLocalPhotos(files);
                if (response != null) {
                    if (before == 0) cloudPhotos.clear();
                    JSONArray items = response.optJSONArray("photos");
                    if (items != null) for (int i = 0; i < items.length(); i++) {
                        JSONObject photo = items.optJSONObject(i);
                        if (photo != null && photo.optString("id").matches("[0-9a-f-]{36}")) {
                            cloudPhotos.put(photo.optString("id"), photo);
                        }
                    }
                    vaultOlder = response.optBoolean("hasOlder") ? response.optLong("nextBefore") : 0;
                }
                renderPrivatePhotos(message);
            });
        });
    }

    private void showLocalPhotos(File[] files) {
        localPhotos.clear();
        for (File file : files) localPhotos.put(privatePhotoId(file), file);
    }

    private void renderPrivatePhotos(String notice) {
        HashSet<String> union = new HashSet<>(localPhotos.keySet());
        union.addAll(cloudPhotos.keySet());
        List<AlbumsPage.VaultPhoto> items = new ArrayList<>();
        for (String id : union) {
            File local = localPhotos.get(id);
            JSONObject cloud = cloudPhotos.get(id);
            long time = local == null ? 0 : local.lastModified();
            if (cloud != null && time == 0) {
                try { time = Instant.parse(cloud.optString("at")).toEpochMilli(); }
                catch (java.time.DateTimeException ignored) {}
            }
            items.add(new AlbumsPage.VaultPhoto(id, local, cloud, time));
        }
        items.sort(Comparator.comparingLong((AlbumsPage.VaultPhoto photo) -> photo.time).reversed());
        albums.showPrivatePhotos(items, vaultOlder > 0, notice != null ? notice : token.isEmpty()
                ? "照片仅本机保存。连接信箱后可以备份。" : "可以一次选多张。云端照片仅你们两人可见。");
    }

    private JSONObject backUpPhoto(File file, String credential) throws IOException, JSONException {
        HeartPhotos.Image photo = HeartPhotos.readFile(file);
        File pending = vaultMarker(file, "pending");
        if (!pending.exists() && !pending.createNewFile()) throw new IOException("Cannot queue backup");
        JSONObject payload = new JSONObject().put("id", privatePhotoId(file)).put("mime", photo.mime)
                .put("data", android.util.Base64.encodeToString(photo.bytes, android.util.Base64.NO_WRAP));
        JSONObject saved;
        try {
            saved = HeartApi.request("/vault", credential, payload).getJSONObject("photo");
        } catch (HeartApi.ApiException error) {
            if (error.status >= 400 && error.status < 500 && error.status != 429) pending.delete();
            throw error;
        }
        if (!privatePhotoId(file).equals(saved.optString("id"))) throw new IOException("Unexpected photo ID");
        File mark = vaultMarker(file, "backed");
        if (!mark.exists() && !mark.createNewFile()) throw new IOException("Cannot confirm backup");
        pending.delete();
        return saved;
    }

    @Override public void backUpLocalPhotos() {
        if (token.isEmpty()) {
            Toast.makeText(this, "请先连接信箱再备份。", Toast.LENGTH_SHORT).show();
            return;
        }
        new AlertDialog.Builder(this).setTitle("将本机照片备份到私密相册？")
                .setMessage("备份后，你们两个人都能查看这些照片。")
                .setNegativeButton("取消", null).setPositiveButton("备份", (dialog, choice) -> {
                    runVaultBatch(new ArrayList<>());
                }).show();
    }

    private File savePrivatePhoto(Uri uri, File directory) throws IOException {
        HeartPhotos.Image image = HeartPhotos.prepare(getContentResolver(), uri);
        File entry = new File(directory, UUID.randomUUID() + "." + HeartPhotos.extension(image.mime));
        android.util.AtomicFile output = new android.util.AtomicFile(entry);
        FileOutputStream stream = output.startWrite();
        try {
            stream.write(image.bytes);
            output.finishWrite(stream);
            return entry;
        } catch (IOException | RuntimeException error) {
            output.failWrite(stream);
            throw error;
        }
    }

    private static boolean pauseVaultUploads(Exception error) {
        if (error instanceof HeartApi.ApiException) {
            HeartApi.ApiException api = (HeartApi.ApiException) error;
            return api.status == 401 || api.status == 429 || "vault_quota_exceeded".equals(api.code);
        }
        return error instanceof java.net.UnknownHostException || error instanceof java.net.ConnectException;
    }

    private void vaultProgress(String credential, String message) {
        main.post(() -> {
            if (!isDestroyed() && credential.equals(token) && vaultImporting) albums.vaultProgress(true, message);
        });
    }

    // The only empty selection is a deliberate retry of previously saved files.
    private void runVaultBatch(List<Uri> selection) {
        if (vaultImporting) return;
        vaultImporting = true;
        String credential = token;
        albums.vaultProgress(true, selection.isEmpty() ? "正在检查本机照片…" : "正在保存 " + selection.size() + " 张照片…");
        vault.execute(() -> {
            List<File> saved = new ArrayList<>();
            List<JSONObject> uploaded = new ArrayList<>();
            int failed = 0;
            boolean ready = true;
            try {
                if (selection.isEmpty()) {
                    for (File file : scanVault(credential)) {
                        if (!vaultMarker(file, "backed").exists()) saved.add(file);
                    }
                } else {
                    File directory = privateAlbumDir(credential);
                    claimLegacyAlbum(credential, directory);
                    for (int index = 0; index < selection.size(); index++) {
                        if (!credential.equals(token)) return;
                        vaultProgress(credential, "正在保存 " + (index + 1) + "/" + selection.size());
                        try {
                            File entry = savePrivatePhoto(selection.get(index), directory);
                            saved.add(entry);
                            // Even if the process exits before the first request, the next
                            // album visit can retry with this same photo ID.
                            if (!credential.isEmpty()) {
                                try { vaultMarker(entry, "pending").createNewFile(); }
                                catch (IOException ignored) { /* backUpPhoto tries again below. */ }
                            }
                        } catch (Exception error) { failed++; }
                    }
                }
            } catch (Exception error) {
                ready = false;
            }
            if (!selection.isEmpty() && !saved.isEmpty()) main.post(() -> {
                if (isDestroyed() || !credential.equals(token)) return;
                for (File file : saved) localPhotos.put(privatePhotoId(file), file);
                renderPrivatePhotos("已存到本机 " + saved.size() + " 张");
            });
            if (!credential.isEmpty()) {
                for (int index = 0; index < saved.size(); index++) {
                    if (!credential.equals(token)) return;
                    vaultProgress(credential, "正在上传 " + (index + 1) + "/" + saved.size());
                    try { uploaded.add(backUpPhoto(saved.get(index), credential)); }
                    catch (Exception error) { if (pauseVaultUploads(error)) break; }
                }
            }
            int localOnly = saved.size() - uploaded.size();
            String summary = !ready ? "本机相册暂时打不开。" :
                    selection.isEmpty() && saved.isEmpty() ? "本机照片已备份。" :
                    (credential.isEmpty() ? "已存到本机 " + saved.size() + " 张" : "已上传 " + uploaded.size() + " 张"
                            + (localOnly > 0 ? " · " + localOnly + " 张仅存本机，可稍后备份" : ""))
                            + (failed > 0 ? " · " + failed + " 张未能保存" : "");
            main.post(() -> {
                if (isDestroyed() || !credential.equals(token)) return;
                vaultImporting = false;
                for (JSONObject photo : uploaded) cloudPhotos.put(photo.optString("id"), photo);
                albums.vaultProgress(false, summary);
                renderPrivatePhotos(summary);
            });
        });
    }

    private interface ReadAlbumImage { HeartPhotos.Image read() throws IOException; }

    @Override public void privateThumbnail(AlbumsPage.VaultPhoto photo, Consumer<Bitmap> result) {
        String credential = token;
        loadThumbnail("vault:" + photo.id, credential, 300, () -> true,
                () -> readPrivatePhoto(photo.local, photo.cloud, credential), result);
    }

    private HeartPhotos.Image readPrivatePhoto(File local, JSONObject cloud, String credential) throws IOException {
        if (local != null && local.exists()) return HeartPhotos.readFile(local);
        if (cloud != null && !credential.isEmpty()) return photoCache.load(cloud, credential);
        throw new IOException("Private photo unavailable");
    }

    @Override public void openPrivatePhoto(AlbumsPage.VaultPhoto photo) {
        String credential = token;
        openAlbumImage("私密照片", () -> readPrivatePhoto(photo.local, photo.cloud, credential), image -> {
            if (!credential.equals(token)) return;
            privatePhotoToSave = photo.local;
            privateCloudToSave = photo.cloud;
            openDocument(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(image.mime).putExtra(Intent.EXTRA_TITLE, HeartPhotos.fileName(image)), SAVE_PRIVATE);
        }, photo.mine() ? () -> confirmPrivateDelete(photo, credential) : null);
    }

    private void confirmPrivateDelete(AlbumsPage.VaultPhoto photo, String credential) {
        if (!photo.mine() || !credential.equals(token)) return;
        new AlertDialog.Builder(this).setTitle("删除这张私密照片？")
                .setMessage("会删除本机副本以及双方相册中已备份的云端副本。")
                .setNegativeButton("取消", null).setPositiveButton("删除", (dialog, button) -> vault.execute(() -> {
                    boolean success = false;
                    try {
                        File local = photo.local;
                        boolean cloudExists = photo.cloud != null || local != null
                                && (vaultMarker(local, "backed").exists() || vaultMarker(local, "pending").exists());
                        if (cloudExists && !credential.isEmpty()) {
                            HeartApi.request("/vault/remove", credential, new JSONObject().put("id", photo.id));
                        }
                        if (local != null) {
                            if (local.exists() && !local.delete()) throw new IOException("Cannot remove private photo");
                            vaultMarker(local, "backed").delete();
                            vaultMarker(local, "pending").delete();
                        }
                        success = true;
                    } catch (IOException | JSONException ignored) {
                        // Keep the local file so a failed cloud delete can be retried.
                    }
                    boolean removed = success;
                    main.post(() -> {
                        if (isDestroyed() || !credential.equals(token)) return;
                        if (removed) {
                            forgetPhoto("vault:" + photo.id, photo.cloud);
                            cloudPhotos.remove(photo.id);
                            localPhotos.remove(photo.id);
                            renderPrivatePhotos(null);
                        }
                        Toast.makeText(this, removed ? "已删除" : "照片删除失败，请重试", Toast.LENGTH_SHORT).show();
                        listPrivatePhotos();
                    });
                })).show();
    }

    private void openAlbumImage(String title, ReadAlbumImage source, Consumer<HeartPhotos.Image> save, Runnable delete) {
        LinearLayout content = column();
        content.setPadding(dp(12), dp(4), dp(12), dp(9));
        TextView feedback = label("正在打开照片…", 14, MUTED);
        feedback.setGravity(Gravity.CENTER);
        add(content, feedback, 0);
        ImageView full = new ImageView(this);
        full.setScaleType(ImageView.ScaleType.FIT_CENTER);
        full.setVisibility(View.GONE);
        full.setContentDescription(title);
        content.addView(full, new LinearLayout.LayoutParams(-1, Math.min(dp(480), Math.round(getResources().getDisplayMetrics().heightPixels * 0.58f))));
        AlertDialog.Builder builder = new AlertDialog.Builder(this).setTitle(title).setView(content)
                .setNegativeButton("关闭", null).setPositiveButton("保存照片", null);
        if (delete != null) builder.setNeutralButton("删除", (dialog, button) -> delete.run());
        AlertDialog viewer = builder.show();
        albumViewer = viewer;
        viewer.setOnDismissListener(dialog -> { if (albumViewer == viewer) albumViewer = null; });
        viewer.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(false);
        photos.execute(() -> {
            try {
                HeartPhotos.Image original = source.read();
                Bitmap image = HeartPhotos.preview(original, 1400);
                main.post(() -> {
                    if (!viewer.isShowing() || isDestroyed()) return;
                    feedback.setVisibility(View.GONE);
                    full.setImageBitmap(image);
                    full.setVisibility(View.VISIBLE);
                    viewer.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(true);
                    viewer.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(view -> save.accept(original));
                });
            } catch (Exception error) {
                main.post(() -> feedback.setText("暂时打不开这张照片，请稍后再试。"));
            }
        });
    }

    private void saveAlbumImage(Uri uri, ReadAlbumImage source) {
        photos.execute(() -> {
            boolean saved;
            try {
                HeartPhotos.save(getContentResolver(), uri, source.read());
                saved = true;
            } catch (Exception error) {
                saved = false;
            }
            boolean result = saved;
            main.post(() -> Toast.makeText(this, result ? "照片已保存" : "照片保存失败，请重试", Toast.LENGTH_SHORT).show());
        });
    }

    private void loadThumbnail(String key, String credential, int size, BooleanSupplier visible,
                               ReadAlbumImage source, Consumer<Bitmap> receive) {
        if (!visible.getAsBoolean()) return;
        Bitmap cached = thumbnails.get(key);
        if (cached != null) {
            receive.accept(cached);
            return;
        }
        ArrayList<Consumer<Bitmap>> existing = loadingPhotos.get(key);
        if (existing != null) {
            if (existing.size() < 16) existing.add(receive);
            return;
        }
        ArrayList<Consumer<Bitmap>> callbacks = new ArrayList<>();
        callbacks.add(receive);
        loadingPhotos.put(key, callbacks);
        photos.execute(() -> {
            Bitmap decoded = null;
            try {
                decoded = HeartPhotos.preview(source.read(), size);
            } catch (Exception ignored) {
                // Opening the full photo can retry a missing preview.
            }
            Bitmap result = decoded;
            main.post(() -> {
                if (loadingPhotos.get(key) != callbacks) return;
                loadingPhotos.remove(key);
                if (result == null || isDestroyed() || !credential.equals(token) || !visible.getAsBoolean()) return;
                thumbnails.put(key, result);
                for (Consumer<Bitmap> callback : callbacks) callback.accept(result);
            });
        });
    }

    private void forgetPhoto(String key, JSONObject photo) {
        thumbnails.remove(key);
        loadingPhotos.remove(key);
        if (photo != null) photoCache.remove(photo, token);
    }

    private void refreshMeals() {
        if (resumed && selectedTab == TAB_PHOTOS && albums.section() == AlbumsPage.MEALS) {
            loadMealDate(albums.date());
        }
    }

    @Override public void loadMealDate(LocalDate date) {
        if (!paired || !resumed || selectedTab != TAB_PHOTOS || albums.section() != AlbumsPage.MEALS) return;
        main.removeCallbacks(refreshMeals);
        String credential = token;
        int request = ++mealRequest;
        String path = "/meals?limit=5&before=" + date.plusDays(3);
        pages.execute(() -> {
            try {
                JSONObject data = HeartApi.request(path, credential, null);
                LocalDate serverToday = LocalDate.parse(data.getString("today"));
                LocalDate firstDay = data.isNull("firstDay") ? null : LocalDate.parse(data.getString("firstDay"));
                JSONArray entries = data.getJSONArray("meals");
                main.post(() -> {
                    if (request != mealRequest || !activeSession(credential)) return;
                    albums.showMeals(date, serverToday, firstDay, entries);
                    main.postDelayed(refreshMeals, date.equals(albums.date()) ? 6000 : 0);
                });
            } catch (Exception error) {
                main.post(() -> {
                    if (request != mealRequest || !activeSession(credential)) return;
                    albums.mealFeedback(HeartApi.explain(error, "暂时读不到打卡记录，正在重试…"));
                    main.postDelayed(refreshMeals, 6500);
                });
            }
        });
    }

    @Override public void manageMeal(String kind, JSONObject meal) {
        LocalDate date = albums.date();
        if (!paired || mealSaving || !date.equals(LocalDate.now(ChatView.ANNIVERSARY_ZONE))
                || (meal != null && (!meal.optBoolean("mine") || !date.toString().equals(meal.optString("date"))))) return;
        ArrayList<String> options = new ArrayList<>();
        options.add(meal == null ? "拍照打卡" : "重新拍照");
        options.add("从相册选照片");
        if (meal != null) options.add("删除打卡");
        new AlertDialog.Builder(this).setTitle(meal == null ? "记录" + mealLabel(kind) : "管理" + mealLabel(kind))
                .setItems(options.toArray(new String[0]), (dialog, choice) -> {
                    if (options.get(choice).equals("删除打卡")) {
                        confirmMealDelete(meal);
                        return;
                    }
                    mealSlot = kind;
                    mealReplaceId = meal == null ? null : meal.optString("id");
                    mealCaptureDate = date;
                    if (choice == 0) takeMealPhoto();
                    else openImagePicker(PICK_MEAL);
                }).show();
    }

    private static String mealLabel(String kind) {
        if ("breakfast".equals(kind)) return "早餐";
        if ("lunch".equals(kind)) return "午餐";
        return "晚餐";
    }

    private void confirmMealDelete(JSONObject meal) {
        if (meal == null) return;
        new AlertDialog.Builder(this).setTitle("删除这条打卡？").setNegativeButton("取消", null)
                .setPositiveButton("删除", (dialog, button) -> {
                    String credential = token;
                    writes.execute(() -> {
                        try {
                            HeartApi.request("/meals/remove", credential, json("id", meal.optString("id")));
                            main.post(() -> {
                                if (activeSession(credential)) {
                                    JSONObject photo = meal.optJSONObject("photo");
                                    if (photo != null) forgetPhoto("meal:" + photo.optString("url"), photo);
                                    HeartWidgets.afterChange(this);
                                    refreshMeals();
                                }
                            });
                        } catch (Exception error) {
                            main.post(() -> {
                                if (!activeSession(credential)) return;
                                refreshMeals();
                                albums.mealFeedback(HeartApi.explain(error, "暂时不能删除打卡，请重试。"));
                            });
                        }
                    });
                }).show();
    }

    private void takeMealPhoto() {
        Uri output = MealCameraProvider.newPhoto();
        Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, output)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        camera.setClipData(ClipData.newRawUri("meal-photo", output));
        try {
            mealCameraOutput = output;
            startActivityForResult(camera, TAKE_MEAL);
        } catch (android.content.ActivityNotFoundException | SecurityException unavailable) {
            mealCameraOutput = null;
            Toast.makeText(this, "相机暂时不可用，可以从相册选照片", Toast.LENGTH_SHORT).show();
            openImagePicker(PICK_MEAL);
        }
    }

    private void acceptMealPhoto(int request, int result, Uri selected, Intent data) {
        Uri output = mealCameraOutput;
        mealCameraOutput = null;
        String slot = mealSlot;
        String replaced = mealReplaceId;
        LocalDate captureDate = mealCaptureDate;
        mealSlot = null;
        mealReplaceId = null;
        mealCaptureDate = null;
        File cameraFile = output == null ? null : MealCameraProvider.output(this, output);
        if (result != RESULT_OK || slot == null || token.isEmpty()) {
            if (cameraFile != null) cameraFile.delete();
            return;
        }
        if (captureDate == null || !captureDate.equals(LocalDate.now(ChatView.ANNIVERSARY_ZONE))) {
            if (cameraFile != null) cameraFile.delete();
            albums.mealFeedback("打卡日期已变更，请在今天重新选一张照片。");
            return;
        }
        if (request == TAKE_MEAL && cameraFile != null && cameraFile.length() > 0) selected = output;
        if (selected == null && data != null && data.getExtras() != null) {
            Object image = data.getExtras().get("data");
            if (image instanceof Bitmap && cameraFile != null) {
                try (FileOutputStream stream = new FileOutputStream(cameraFile)) {
                    if (((Bitmap) image).compress(Bitmap.CompressFormat.JPEG, 88, stream)) selected = output;
                } catch (IOException ignored) {
                    // Camera fallback may return an unreadable image.
                }
            }
        }
        if (selected == null) {
            if (cameraFile != null) cameraFile.delete();
            albums.mealFeedback("没有读到照片，请重试或从相册选照片。");
            return;
        }
        Uri photo = selected;
        String credential = token;
        mealSaving = true;
        albums.mealFeedback("正在保存打卡…");
        writes.execute(() -> {
            try {
                HeartPhotos.Image image = HeartPhotos.prepareJpeg(getContentResolver(), photo);
                JSONObject body = new JSONObject().put("id", UUID.randomUUID().toString()).put("meal", slot)
                        .put("expectedDay", captureDate.toString())
                        .put("mime", image.mime).put("data", android.util.Base64.encodeToString(image.bytes, android.util.Base64.NO_WRAP));
                if (replaced != null && !replaced.isEmpty()) body.put("replaceId", replaced);
                uploadMeal(credential, body, true);
            } catch (Exception error) {
                main.post(() -> {
                    mealSaving = false;
                    if (activeSession(credential)) albums.mealFeedback("这张照片无法读取，请换一张试试。");
                });
            } finally {
                if (cameraFile != null) cameraFile.delete();
            }
        });
    }

    private void uploadMeal(String credential, JSONObject body, boolean retry) {
        try {
            HeartApi.request("/meals", credential, body);
            main.post(() -> {
                mealSaving = false;
                if (!activeSession(credential)) return;
                HeartWidgets.afterChange(this);
                refreshMeals();
                Toast.makeText(this, "打卡已保存", Toast.LENGTH_SHORT).show();
            });
        } catch (Exception error) {
            main.post(() -> {
                mealSaving = false;
                if (!activeSession(credential)) return;
                if (unauthorized(error)) {
                    expireSession();
                    return;
                }
                boolean conflict = error instanceof HeartApi.ApiException && ((HeartApi.ApiException) error).status == 409;
                if (conflict) refreshMeals();
                albums.mealFeedback(HeartApi.explain(error, "打卡保存未确认，请稍后重试。"));
                int status = error instanceof HeartApi.ApiException ? ((HeartApi.ApiException) error).status : 0;
                boolean uncertain = status == 0 || (status >= 500 && status != 507);
                if (retry && uncertain && resumed && selectedTab == TAB_PHOTOS) {
                    new AlertDialog.Builder(this).setTitle("重试保存打卡？").setNegativeButton("取消", null)
                            .setPositiveButton("重试", (dialog, button) -> {
                                if (!activeSession(credential) || mealSaving) return;
                                mealSaving = true;
                                albums.mealFeedback("正在保存打卡…");
                                writes.execute(() -> uploadMeal(credential, body, false));
                            }).show();
                }
            });
        }
    }

    @Override public void openMealPhoto(JSONObject meal) {
        JSONObject photo = meal.optJSONObject("photo");
        if (photo == null) return;
        String credential = token;
        openAlbumImage(mealLabel(meal.optString("meal")) + "打卡", () -> photoCache.load(photo, credential), image -> {
            mealPhotoToSave = photo;
            openDocument(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(image.mime).putExtra(Intent.EXTRA_TITLE, HeartPhotos.fileName(image)), SAVE_MEAL);
        }, null);
    }

    @Override public void mealThumbnail(JSONObject photo, Consumer<Bitmap> result) {
        String credential = token;
        loadThumbnail("meal:" + photo.optString("url"), credential, 300, () -> true,
                () -> photoCache.load(photo, credential), result);
    }

    private void sendPhoto(Uri uri) {
        sending = true;
        chat.setSending(true);
        chat.showFeedback("正在准备照片…");
        String credential = token;
        long reply = quote == null ? 0 : quote.optLong("seq");
        String id = UUID.randomUUID().toString();
        writes.execute(() -> {
            try {
                HeartPhotos.Image image = HeartPhotos.prepare(getContentResolver(), uri);
                JSONObject body = new JSONObject().put("id", id).put("mime", image.mime)
                        .put("data", android.util.Base64.encodeToString(image.bytes, android.util.Base64.NO_WRAP));
                if (reply > 0) body.put("replyTo", reply);
                main.post(() -> {
                    if (activeSession(credential)) chat.showFeedback("正在发送照片…");
                });
                uploadPhoto(credential, body, reply, true);
            } catch (Exception error) {
                main.post(() -> {
                    sending = false;
                    if (!activeSession(credential)) return;
                    chat.setSending(false);
                    chat.showFeedback("读不到这张图片，请换一张试试");
                });
            }
        });
    }

    private void uploadPhoto(String credential, JSONObject body, long reply, boolean mayRetry) {
        try {
            JSONObject message = HeartApi.request("/photos", credential, body).getJSONObject("message");
            main.post(() -> {
                sending = false;
                if (!activeSession(credential)) return;
                if (quote != null && quote.optLong("seq") == reply) clearQuote();
                merge(new JSONArray().put(message), false);
                chat.setSending(false);
                chat.showFeedback("");
                feedbackOnSend(false);
                renderMessages(true, true);
            });
        } catch (Exception error) {
            main.post(() -> {
                sending = false;
                if (!activeSession(credential)) return;
                chat.setSending(false);
                if (unauthorized(error)) {
                    expireSession();
                    return;
                }
                int status = error instanceof HeartApi.ApiException ? ((HeartApi.ApiException) error).status : 0;
                if (status == 507 || (status > 0 && status < 500 && status != 429)) {
                    chat.showFeedback(HeartApi.explain(error, "这张照片无法发送"));
                    return;
                }
                chat.showFeedback("照片发送未确认");
                if (mayRetry && resumed) new AlertDialog.Builder(this).setTitle("重试发送照片？")
                        .setMessage("原照片会用同一个消息编号重试。")
                        .setNegativeButton("稍后", null)
                        .setPositiveButton("重试", (dialog, which) -> {
                            if (!activeSession(credential) || sending) return;
                            sending = true;
                            chat.setSending(true);
                            chat.showFeedback("正在发送照片…");
                            writes.execute(() -> uploadPhoto(credential, body, reply, false));
                        }).show();
            });
        }
    }

    @Override public void startVoiceHold() {
        if (!resumed || chat == null || sending || recorder != null || voiceDraftFile != null) return;
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST_MIC);
            return;
        }
        startRecording();
    }

    @Override public void finishVoiceHold(boolean keep) {
        finishRecording(keep);
    }

    private void startRecording() {
        if (!resumed || selectedTab != TAB_CHAT || chat == null || recorder != null || sending) return;
        stopVoice();
        MediaRecorder next = Build.VERSION.SDK_INT >= 31 ? new MediaRecorder(this) : new MediaRecorder();
        java.io.File file = null;
        try {
            file = java.io.File.createTempFile("voice-", ".m4a", getCacheDir());
            next.setAudioSource(MediaRecorder.AudioSource.MIC);
            next.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            next.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            next.setAudioChannels(1);
            next.setAudioSamplingRate(32000);
            next.setAudioEncodingBitRate(48000);
            next.setOutputFile(file.getAbsolutePath());
            next.prepare();
            next.start();
            recorder = next;
            recordingFile = file;
            recordingStart = SystemClock.elapsedRealtime();
            chat.setRecording(true);
            chat.showFeedback("");
            main.postDelayed(recordingLimit, 59_800);
        } catch (Exception error) {
            next.release();
            if (file != null) file.delete();
            chat.showFeedback("当前无法录音，请检查麦克风权限与占用情况");
        }
    }

    private void finishRecording(boolean sendRecorded) {
        MediaRecorder current = recorder;
        if (current == null) return;
        recorder = null;
        main.removeCallbacks(recordingLimit);
        java.io.File file = recordingFile;
        recordingFile = null;
        long duration = Math.min(60_000, SystemClock.elapsedRealtime() - recordingStart);
        boolean valid = false;
        try {
            current.stop();
            valid = duration >= 250 && file != null && file.length() > 0 && file.length() <= VOICE_LIMIT;
        } catch (RuntimeException ignored) {
            // Android rejects recordings stopped before the encoder produced usable samples.
        } finally {
            current.release();
        }
        if (chat != null) {
            chat.setRecording(false);
            chat.showFeedback(sendRecorded && !valid ? "录音太短或未录到声音，再试一次" : "");
        }
        if (valid && sendRecorded && chat != null) {
            voiceDraftFile = file;
            voiceDraftDuration = duration;
            chat.reviewVoice(duration);
        } else if (file != null) file.delete();
    }

    private void stopPreview() {
        if (previewPlayer != null) {
            previewPlayer.release();
            previewPlayer = null;
        }
    }

    @Override public void previewVoice() {
        if (voiceDraftFile == null) return;
        stopVoice();
        stopPreview();
        try {
            previewPlayer = new MediaPlayer();
            previewPlayer.setDataSource(voiceDraftFile.getPath());
            previewPlayer.prepare();
            previewPlayer.setOnCompletionListener(player -> stopPreview());
            previewPlayer.start();
        } catch (Exception unavailable) {
            stopPreview();
            chat.showFeedback("这段语音暂时无法试听");
        }
    }

    @Override public void discardVoice() {
        finishRecording(false);
        stopPreview();
        if (voiceDraftFile != null) {
            voiceDraftFile.delete();
            voiceDraftFile = null;
            if (chat != null) chat.setRecording(false);
        }
    }

    @Override public void sendDraftVoice() {
        if (voiceDraftFile == null || sending || !resumed) return;
        stopPreview();
        java.io.File ready = voiceDraftFile;
        voiceDraftFile = null;
        chat.setRecording(false);
        sendVoice(ready, voiceDraftDuration);
    }

    private void sendVoice(java.io.File file, long duration) {
        sending = true;
        chat.setSending(true);
        chat.showFeedback("正在发送语音…");
        String credential = token;
        long reply = quote == null ? 0 : quote.optLong("seq");
        writes.execute(() -> {
            try {
                byte[] data = java.nio.file.Files.readAllBytes(file.toPath());
                JSONObject body = new JSONObject().put("id", UUID.randomUUID().toString()).put("mime", "audio/mp4")
                        .put("durationMs", duration).put("data", android.util.Base64.encodeToString(data, android.util.Base64.NO_WRAP));
                if (reply > 0) body.put("replyTo", reply);
                uploadVoice(credential, body, reply, true);
            } catch (Exception error) {
                main.post(() -> {
                    sending = false;
                    if (!activeSession(credential)) return;
                    chat.setSending(false);
                    chat.showFeedback("无法读取录音，请重录一段");
                });
            } finally {
                file.delete();
            }
        });
    }

    private void uploadVoice(String credential, JSONObject body, long reply, boolean mayRetry) {
        try {
            JSONObject message = HeartApi.request("/voices", credential, body).getJSONObject("message");
            main.post(() -> {
                sending = false;
                if (!activeSession(credential)) return;
                if (quote != null && quote.optLong("seq") == reply) clearQuote();
                merge(new JSONArray().put(message), false);
                chat.setSending(false);
                chat.showFeedback("");
                feedbackOnSend(false);
                renderMessages(true, true);
            });
        } catch (Exception error) {
            main.post(() -> {
                sending = false;
                if (!activeSession(credential)) return;
                chat.setSending(false);
                if (unauthorized(error)) {
                    expireSession();
                    return;
                }
                chat.showFeedback(HeartApi.explain(error, "语音发送未确认"));
                boolean transientError = !(error instanceof HeartApi.ApiException) || ((HeartApi.ApiException) error).status >= 500
                        || ((HeartApi.ApiException) error).status == 429;
                if (transientError && mayRetry && resumed) new AlertDialog.Builder(this).setTitle("重试发送语音？")
                        .setNegativeButton("稍后", null)
                        .setPositiveButton("重试", (dialog, which) -> {
                            if (!activeSession(credential) || sending || recorder != null) return;
                            sending = true;
                            chat.setSending(true);
                            chat.showFeedback("正在发送语音…");
                            writes.execute(() -> uploadVoice(credential, body, reply, false));
                        }).show();
            });
        }
    }

    @Override public void playVoice(JSONObject message) {
        long sequence = message.optLong("seq");
        JSONObject voice = message.optJSONObject("voice");
        if (sequence <= 0 || voice == null || retractedRows.contains(sequence) || recorder != null) return;
        boolean alreadyPlaying = playingSequence == sequence;
        stopVoice();
        if (alreadyPlaying) return;
        String route = voice.optString("url");
        if (!route.matches("/heart-note/api/voices/[0-9a-fA-F-]{36}")) return;
        String credential = token;
        int request = ++playRequest;
        playingSequence = sequence;
        chat.setPlayingVoice(sequence);
        chat.showFeedback("");
        photos.execute(() -> {
            java.io.File cached = null;
            try {
                cached = java.io.File.createTempFile("voice-play-", ".media", getCacheDir());
                downloadVoice(route, credential, cached);
                java.io.File complete = cached;
                main.post(() -> {
                    if (request == playRequest && activeSession(credential) && !retractedRows.contains(sequence)) {
                        playCachedVoice(complete);
                    } else complete.delete();
                });
            } catch (Exception error) {
                if (cached != null) cached.delete();
                main.post(() -> {
                    if (request != playRequest || !activeSession(credential)) return;
                    stopVoice();
                    chat.showFeedback("语音暂时无法播放，可以再点一次");
                });
            }
        });
    }

    private static void downloadVoice(String route, String credential, java.io.File output) throws java.io.IOException {
        java.net.URL url = new java.net.URL(new java.net.URL(HeartApi.SITE), route);
        java.net.HttpURLConnection connection = (java.net.HttpURLConnection) url.openConnection();
        try {
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(15000);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("Authorization", "Bearer " + credential);
            if (connection.getResponseCode() != 200) throw new java.io.IOException("Voice unavailable");
            String mime = connection.getContentType();
            if (!"audio/mp4".equals(mime) && !"audio/webm".equals(mime) && !"audio/ogg".equals(mime)) {
                throw new java.io.IOException("Unexpected voice type");
            }
            try (java.io.InputStream stream = connection.getInputStream();
                 java.io.FileOutputStream file = new java.io.FileOutputStream(output)) {
                byte[] block = new byte[8192];
                int total = 0;
                for (int count; (count = stream.read(block)) != -1; ) {
                    total += count;
                    if (total > VOICE_LIMIT) throw new java.io.IOException("Voice too large");
                    file.write(block, 0, count);
                }
                if (total == 0) throw new java.io.IOException("Empty voice");
            }
        } finally {
            connection.disconnect();
        }
    }

    private void playCachedVoice(java.io.File file) {
        MediaPlayer source = new MediaPlayer();
        try (java.io.FileInputStream input = new java.io.FileInputStream(file)) {
            source.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            source.setDataSource(input.getFD());
            source.setOnPreparedListener(ready -> {
                if (player == ready) {
                    try {
                        ready.start();
                    } catch (IllegalStateException unusable) {
                        stopVoice();
                        if (chat != null) chat.showFeedback("语音暂时无法播放，可以再点一次");
                    }
                }
            });
            source.setOnCompletionListener(ended -> {
                if (player == ended) stopVoice();
            });
            source.setOnErrorListener((failed, category, detail) -> {
                if (player == failed) {
                    stopVoice();
                    if (chat != null) chat.showFeedback("语音暂时无法播放，可以再点一次");
                }
                return true;
            });
            player = source;
            source.prepareAsync();
        } catch (Exception error) {
            if (player != source) source.release();
            stopVoice();
            if (chat != null) chat.showFeedback("语音暂时无法播放，可以再点一次");
        } finally {
            file.delete();
        }
    }

    private void stopVoice() {
        playRequest++;
        if (player != null) {
            player.release();
            player = null;
        }
        playingSequence = 0;
        if (chat != null) chat.setPlayingVoice(0);
    }

    @Override public void thumbnail(JSONObject photo, Consumer<Bitmap> receive) {
        String id = photo.optString("id");
        if (id.isEmpty()) return;
        String credential = token;
        loadThumbnail("chat:" + id, credential, 220, () -> photoStillVisible(id),
                () -> photoCache.load(photo, credential), receive);
    }

    private boolean photoStillVisible(String id) {
        for (JSONObject message : history.values()) {
            JSONObject photo = message.optJSONObject("photo");
            if (photo != null && id.equals(photo.optString("id"))) return true;
        }
        return false;
    }

    @Override public void openPhoto(JSONObject message) {
        JSONObject photo = message.optJSONObject("photo");
        long seq = message.optLong("seq");
        if (photo == null || retractedRows.contains(seq)) return;
        if (photoViewer != null) photoViewer.dismiss();
        LinearLayout content = column();
        content.setPadding(dp(14), dp(4), dp(14), dp(10));
        TextView feedback = label("正在打开照片…", 14, MUTED);
        feedback.setGravity(Gravity.CENTER);
        add(content, feedback, 0);
        ImageView full = new ImageView(this);
        full.setScaleType(ImageView.ScaleType.FIT_CENTER);
        full.setVisibility(View.GONE);
        full.setContentDescription("照片");
        content.addView(full, new LinearLayout.LayoutParams(-1, Math.min(dp(480), Math.round(getResources().getDisplayMetrics().heightPixels * 0.58f))));
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle("照片").setView(content)
                .setNegativeButton("关闭", null).setPositiveButton("保存照片", null).create();
        photoViewer = dialog;
        viewedPhotoSeq = seq;
        dialog.setOnDismissListener(closed -> {
            if (photoViewer == dialog) {
                photoViewer = null;
                viewedPhotoSeq = 0;
            }
        });
        dialog.show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(false);
        String credential = token;
        photos.execute(() -> {
            try {
                HeartPhotos.Image original = photoCache.load(photo, credential);
                Bitmap preview = HeartPhotos.preview(original, 1200);
                main.post(() -> {
                    if (photoViewer != dialog || !activeSession(credential) || retractedRows.contains(seq)) return;
                    feedback.setVisibility(View.GONE);
                    full.setImageBitmap(preview);
                    full.setVisibility(View.VISIBLE);
                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(true);
                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(view -> {
                        photoToSave = message;
                        photoToSaveBytes = original;
                        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                                .setType(original.mime).putExtra(Intent.EXTRA_TITLE, HeartPhotos.fileName(original));
                        openDocument(save, SAVE_PHOTO);
                    });
                });
            } catch (Exception error) {
                main.post(() -> {
                    if (photoViewer == dialog) feedback.setText("照片暂时打不开，关闭后可以再试一次。");
                });
            }
        });
    }

    private void savePhoto(Uri uri, JSONObject message, HeartPhotos.Image cached) {
        JSONObject photo = message.optJSONObject("photo");
        if (photo == null || retractedRows.contains(message.optLong("seq"))) return;
        String credential = token;
        photos.execute(() -> {
            try {
                HeartPhotos.Image original = cached == null ? photoCache.load(photo, credential) : cached;
                HeartPhotos.save(getContentResolver(), uri, original);
                main.post(() -> Toast.makeText(this, "照片已保存", Toast.LENGTH_SHORT).show());
            } catch (Exception error) {
                main.post(() -> Toast.makeText(this, "照片保存失败，请重试", Toast.LENGTH_SHORT).show());
            }
        });
    }

    @Override public void messageMenu(JSONObject message) {
        long seq = message.optLong("seq");
        if (retractedRows.contains(seq)) return;
        boolean mine = message.optBoolean("mine");
        boolean photo = "photo".equals(message.optString("kind"));
        ArrayList<String> options = new ArrayList<>();
        options.add("引用回复");
        if (photo) options.add("查看照片");
        if (mine) options.add("撤回消息");
        new AlertDialog.Builder(this).setTitle("消息操作").setItems(options.toArray(new String[0]), (dialog, index) -> {
            switch (options.get(index)) {
                case "引用回复": quote(message); break;
                case "查看照片": openPhoto(message); break;
                case "撤回消息": confirmRetraction(seq); break;
            }
        }).show();
    }

    private void confirmRetraction(long seq) {
        new AlertDialog.Builder(this).setTitle("撤回这条消息？")
                .setMessage("这条消息会从双方的对话里消失。")
                .setNegativeButton("取消", null)
                .setPositiveButton("撤回", (dialog, index) -> retract(seq)).show();
    }

    private void retract(long seq) {
        String credential = token;
        writes.execute(() -> {
            try {
                JSONObject response = HeartApi.request("/messages/retract", credential, json("seq", seq));
                JSONObject message = response.getJSONObject("message");
                main.post(() -> {
                    if (!activeSession(credential)) return;
                    retractInMemory(seq);
                    merge(new JSONArray().put(message), false);
                    renderMessages(false, false);
                });
            } catch (Exception error) {
                main.post(() -> {
                    if (activeSession(credential)) chat.showFeedback(HeartApi.explain(error, "暂时无法撤回，稍后再试"));
                });
            }
        });
    }

    private void reconcileRetractions() {
        if (fetchingRetractions || !resumed || !paired || appliedRetractionVersion >= retractionVersion) return;
        fetchingRetractions = true;
        String credential = token;
        long after = appliedRetractionVersion;
        pages.execute(() -> {
            try {
                JSONObject result = HeartApi.request("/retractions?after=" + after, credential, null);
                JSONArray rows = result.optJSONArray("retractions");
                JSONArray receipts = result.optJSONArray("voiceReads");
                long updated = result.optLong("version", after);
                main.post(() -> {
                    if (!activeSession(credential)) return;
                    fetchingRetractions = false;
                    if (rows != null) {
                        for (int i = 0; i < rows.length(); i++) retractInMemory(rows.optLong(i));
                    }
                    if (receipts != null) {
                        for (int i = 0; i < receipts.length(); i++) markVoiceInHistory(receipts.optLong(i));
                    }
                    if ((rows != null && rows.length() > 0) || (receipts != null && receipts.length() > 0)) {
                        renderMessages(false, false);
                    }
                    appliedRetractionVersion = Math.max(appliedRetractionVersion, updated);
                    if (updated > after) reconcileRetractions();
                });
            } catch (Exception error) {
                main.post(() -> {
                    if (!activeSession(credential)) return;
                    fetchingRetractions = false;
                    main.postDelayed(this::reconcileRetractions, 3800);
                });
            }
        });
    }

    private void markVoiceInHistory(long sequence) {
        JSONObject item = history.get(sequence);
        if (item == null || !"voice".equals(item.optString("kind"))) return;
        JSONObject received = copyMessage(item);
        try {
            received.put("voiceRead", true);
            history.put(sequence, received);
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private void retractInMemory(long seq) {
        if (seq <= 0 || !retractedRows.add(seq)) return;
        JSONObject original = history.get(seq);
        if (original != null) {
            if (peerHeart(original)) HeartWidgets.afterChange(this);
            if (chat != null && selectedTab == TAB_CHAT) chat.shatter(seq);
            JSONObject photo = original.optJSONObject("photo");
            if (photo != null) forgetPhoto("chat:" + photo.optString("id"), photo);
            history.put(seq, tombstone(original));
        }
        for (java.util.Map.Entry<Long, JSONObject> entry : history.entrySet()) {
            JSONObject message = entry.getValue();
            JSONObject reply = message.optJSONObject("reply");
            if (reply != null && reply.optLong("seq") == seq) entry.setValue(redactReply(message, reply));
        }
        if (quote != null && quote.optLong("seq") == seq) {
            quote = tombstone(quote);
            if (chat != null) chat.showReply(quote);
            persistDraft();
        }
        if (viewedPhotoSeq == seq && photoViewer != null) photoViewer.dismiss();
        if (playingSequence == seq) stopVoice();
        if (photoToSave != null && photoToSave.optLong("seq") == seq) {
            photoToSave = null;
            photoToSaveBytes = null;
        }
    }

    private static JSONObject tombstone(JSONObject message) {
        JSONObject result = copyMessage(message);
        result.remove("photo");
        result.remove("voice");
        result.remove("reply");
        try {
            result.put("kind", "retracted").put("text", "");
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
        return result;
    }

    private static JSONObject redactReply(JSONObject message, JSONObject reply) {
        JSONObject result = copyMessage(message);
        try {
            result.put("reply", tombstone(reply));
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
        return result;
    }

    private static JSONObject copyMessage(JSONObject message) {
        try {
            return new JSONObject(message.toString());
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private void editAnniversary() {
        if (!paired) return;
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

    private void quote(JSONObject message) {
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
        if (!resumed || selectedTab != TAB_CHAT) return;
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
                    if (!activeSession(credential)) return;
                    receiveState(state);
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
        return BellService.canNotify(this);
    }

    private void openNotificationSettings() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        NotificationChannel channel = manager.getNotificationChannel(BellService.LETTER_CHANNEL);
        boolean showChannel = manager.areNotificationsEnabled() && channel != null;
        Intent settings = new Intent(showChannel ? android.provider.Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS
                : android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName());
        if (showChannel) settings.putExtra(android.provider.Settings.EXTRA_CHANNEL_ID, BellService.LETTER_CHANNEL);
        try {
            startActivity(settings);
        } catch (android.content.ActivityNotFoundException unavailable) {
            Toast.makeText(this, "请在系统设置中打开应用通知", Toast.LENGTH_SHORT).show();
        }
    }

    private void notificationDialog() {
        if (prefs.getBoolean(HeartApi.BACKGROUND, false) && canNotify()) {
            new AlertDialog.Builder(this).setTitle("后台提醒已开启")
                    .setMessage("通知栏会显示收信状态，即使回到桌面也能收到提醒。")
                    .setNegativeButton("继续开启", null).setPositiveButton("关闭后台提醒", (dialog, which) -> {
                        prefs.edit().putBoolean(HeartApi.BACKGROUND, false).apply();
                        stopService(new Intent(this, BellService.class));
                        main.postDelayed(this::refreshSettings, 250);
                    }).show();
            return;
        }
        new AlertDialog.Builder(this).setTitle("开启后台提醒？")
                .setMessage("对方寄来消息时，手机会提醒你。开启后通知栏会常驻一条收信状态。长按底部「聊天」即可管理。")
                .setNegativeButton("稍后", null).setPositiveButton("开启", (dialog, which) -> {
                    if (canNotify()) enableBell();
                    else if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                            && (!prefs.getBoolean(NOTIFICATION_ASKED, false)
                            || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) {
                        prefs.edit().putBoolean(NOTIFICATION_ASKED, true).apply();
                        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 22);
                    } else {
                        prefs.edit().putBoolean(HeartApi.BACKGROUND, true).apply();
                        openNotificationSettings();
                    }
                }).show();
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(request, permissions, results);
        if (request == LocationPage.REQUEST_PERMISSION) locationPage.permissionResult();
        if (request == 22 && canNotify()) enableBell();
        if (request == REQUEST_MIC && chat != null) {
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) chat.showFeedback("已开启麦克风，按住说话");
            else chat.showFeedback("开启麦克风权限后就能发送语音");
        }
    }

    private void enableBell() {
        prefs.edit().putBoolean(HeartApi.BACKGROUND, true).apply();
        startBell();
        main.postDelayed(this::refreshSettings, 280);
    }

    private void startBell() {
        try {
            startForegroundService(new Intent(this, BellService.class));
        } catch (RuntimeException unavailable) {
            Toast.makeText(this, "手机暂时无法开启后台提醒", Toast.LENGTH_SHORT).show();
        }
    }

    private int dp(int amount) { return style.dp(amount); }

    private LinearLayout column() { return style.column(); }

    private TextView label(String text, int size, int color) {
        TextView view = style.label(text, size, color);
        view.setLineSpacing(dp(2), 1);
        return view;
    }

    private TextView button(String text, boolean primary, Runnable action) {
        return style.button(text, primary, action);
    }

    private GradientDrawable surface(int color, int radius, int border) { return style.surface(color, radius, border); }

    private void add(LinearLayout parent, View child, int top) { style.add(parent, child, top); }
}

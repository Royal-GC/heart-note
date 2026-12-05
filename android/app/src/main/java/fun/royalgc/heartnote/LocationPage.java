package fun.royalgc.heartnote;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Typeface;
import android.graphics.drawable.InsetDrawable;
import android.location.Address;
import android.location.Geocoder;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.view.Gravity;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.List;
import java.util.LinkedHashSet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

final class LocationPage extends LinearLayout {
    static final int REQUEST_PERMISSION = 57;
    private static final ExecutorService NETWORK = Executors.newSingleThreadExecutor();
    private static final ExecutorService ADDRESSES = Executors.newSingleThreadExecutor();
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("M月d日 HH:mm", Locale.CHINA)
            .withZone(ZoneId.systemDefault());
    private final Activity activity;
    private final HeartStyle style;
    private final LocationSharing sharing;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final TextView position;
    private final TextView when;
    private final PartnerMap preview;
    private final LinearLayout mapFooter;
    private final TextView detail;
    private final TextView toggle;
    private final TextView background;
    private final LinearLayout settings;
    private String session = "";
    private boolean foreground;
    private boolean viewing;
    private boolean fetching;
    private boolean destroyed;
    private long request;
    private double peerLat, peerLon;
    private int peerAccuracy;
    private String addressPoint = "";
    private String address = "";
    private String updateLabel = "";
    private final Runnable tick = this::tick;

    LocationPage(Activity activity) {
        super(activity);
        this.activity = activity;
        style = new HeartStyle(activity);
        sharing = LocationSharing.get(activity);
        setOrientation(VERTICAL);
        setBackgroundColor(HeartStyle.PAPER);
        setPadding(style.dp(12), style.dp(3), style.dp(12), style.dp(3));
        preview = new PartnerMap(activity, style);
        LinearLayout heading = new LinearLayout(activity);
        heading.setGravity(Gravity.CENTER_VERTICAL);
        heading.setPadding(style.dp(4), 0, 0, 0);
        TextView title = style.pageTitle(MainActivity.PEER_NAME + "的位置");
        title.setTextSize(19);
        title.setCompoundDrawables(style.icon(R.drawable.hn_location, 17, HeartStyle.WINE), null, null, null);
        title.setCompoundDrawablePadding(style.dp(7));
        heading.addView(title, new LinearLayout.LayoutParams(0, -2, 1));
        ImageButton refresh = mapButton(R.drawable.location_refresh, "刷新位置", () -> {
            sharing.refresh();
            preview.retry();
            if (!session.isEmpty() && !fetching) fetch();
        });
        heading.addView(refresh, new LinearLayout.LayoutParams(style.dp(48), style.dp(48)));
        addView(heading, new LinearLayout.LayoutParams(-1, -2));

        LinearLayout.LayoutParams mapSpace = new LinearLayout.LayoutParams(-1, 0, 1);
        mapSpace.topMargin = style.dp(3);
        addView(preview, mapSpace);

        mapFooter = new LinearLayout(activity);
        mapFooter.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout info = style.column();
        info.setGravity(Gravity.CENTER_VERTICAL);
        info.setPadding(style.dp(4), style.dp(4), style.dp(4), style.dp(4));
        info.setMinimumHeight(style.dp(48));
        info.setFocusable(true);
        info.setBackground(style.selection(0, 11, 0));
        info.setOnClickListener(view -> showDetails());
        position = style.label("", 13, HeartStyle.INK);
        position.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        position.setMaxLines(1);
        position.setEllipsize(TextUtils.TruncateAt.END);
        when = style.label("", 11, HeartStyle.MUTED);
        when.setMaxLines(1);
        when.setEllipsize(TextUtils.TruncateAt.END);
        style.add(info, position, 0);
        style.add(info, when, 1);
        mapFooter.addView(info, new LinearLayout.LayoutParams(0, -2, 1));
        ImageButton open = mapButton(R.drawable.location_open_map, "在地图中查看", this::map);
        mapFooter.addView(open, new LinearLayout.LayoutParams(style.dp(48), style.dp(48)));
        LinearLayout.LayoutParams footerSpace = new LinearLayout.LayoutParams(-1, -2);
        footerSpace.topMargin = style.dp(3);
        addView(mapFooter, footerSpace);

        clearPeer("对方还没有位置记录");
        settings = settingsCard();
        style.add(settings, style.sectionTitle("位置"), 0);
        detail = style.label("", 13, HeartStyle.MUTED);
        style.add(settings, detail, 6);
        toggle = style.button("", false, this::changePermission);
        style.add(settings, toggle, 9);
        background = style.button("", false, this::changeBackground);
        style.add(settings, background, 7);
        refreshSettings();
    }

    private ImageButton mapButton(int resource, String description, Runnable action) {
        ImageButton button = style.iconButton(resource, description, action);
        int iconPadding = style.dp(15);
        button.setPadding(iconPadding, iconPadding, iconPadding, iconPadding);
        button.setBackground(new InsetDrawable(style.selection(HeartStyle.BLUSH, 17, 0), style.dp(7)));
        button.setTooltipText(description);
        return button;
    }

    private LinearLayout settingsCard() {
        LinearLayout card = style.column();
        int inset = style.dp(16);
        card.setPadding(inset, inset, inset, inset);
        card.setBackground(style.surface(HeartStyle.CARD, 18, HeartStyle.LINE));
        return card;
    }

    LinearLayout settings() { return settings; }
    void updateSession(String token, boolean active, boolean pageShown) {
        if (destroyed || session.equals(token) && foreground == active && viewing == pageShown) return;
        boolean changed = !session.equals(token);
        boolean fresh = changed || !foreground || !viewing && pageShown;
        if (changed) {
            session = token;
            request++;
            fetching = false;
            clearPeer(token.isEmpty() ? "配对后可查看对方的位置" : "正在读取位置…");
        }
        foreground = active;
        viewing = pageShown;
        if (!viewing) preview.clearPoint();
        preview.setActive(active && pageShown);
        sharing.configure(token, active, fresh);
        tick();
    }

    private void changePermission() {
        if (session.isEmpty()) return;
        if (sharing.allowed()) {
            sharing.setSharing(false);
            tick();
            return;
        }
        new AlertDialog.Builder(activity).setTitle("允许对方查看我的位置？")
                .setMessage("开启后，使用心上铃期间会更新你的位置，供" + MainActivity.PEER_NAME + "查看。关闭会清除已上传的位置。")
                .setNegativeButton("取消", null).setPositiveButton("允许", (dialog, button) -> {
                    if (sharing.granted()) enable();
                    else activity.requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION}, REQUEST_PERMISSION);
                }).show();
    }

    private void changeBackground() {
        if (!sharing.allowed()) return;
        if (sharing.backgroundAllowed()) {
            sharing.setBackground(false);
            tick();
            return;
        }
        new AlertDialog.Builder(activity).setTitle("切到后台后继续更新位置？")
                .setMessage("开启后，切到后台或锁屏时仍可更新位置，供" + MainActivity.PEER_NAME
                        + "查看。你可以在这里或从系统通知停止后台更新。")
                .setNegativeButton("取消", null).setPositiveButton("开启", (dialog, button) -> {
                    sharing.setBackground(true);
                    tick();
                }).show();
    }

    void permissionResult() {
        if (sharing.granted() && !session.isEmpty()) enable();
        else Toast.makeText(activity, "本机定位未开启，仍可查看对方的位置", Toast.LENGTH_SHORT).show();
    }

    private void enable() {
        sharing.setSharing(true);
        tick();
    }

    private void tick() {
        main.removeCallbacks(tick);
        if (!destroyed && !session.isEmpty() && foreground) sharing.recheck();
        refreshSettings();
        if (destroyed || session.isEmpty() || !foreground) return;
        if (viewing && !fetching) fetch();
        if (viewing || sharing.allowed() || sharing.pendingClear()) main.postDelayed(tick, 20_000);
    }

    private void fetch() {
        String credential = session;
        long reading = ++request;
        fetching = true;
        NETWORK.execute(() -> {
            JSONObject peer = null;
            String error = "";
            try { peer = HeartApi.request("/location", credential, null).optJSONObject("peer"); }
            catch (Exception problem) { error = "位置暂时无法更新，请稍后再试"; }
            JSONObject entry = peer;
            String message = error;
            main.post(() -> {
                if (destroyed || reading != request) return;
                fetching = false;
                if (!session.equals(credential) || !foreground || !viewing) return;
                if (entry == null) {
                    if (message.isEmpty() || mapFooter.getVisibility() != VISIBLE) {
                        clearPeer(message.isEmpty() ? "对方还没有位置记录" : message);
                    } else {
                        preview.showPoint(peerLat, peerLon, peerAccuracy);
                        when.setText("刷新失败 · " + updateLabel);
                    }
                    return;
                }
                try {
                    double latitude = entry.getDouble("lat");
                    double longitude = entry.getDouble("lon");
                    if (!Double.isFinite(latitude) || Math.abs(latitude) > 90
                            || !Double.isFinite(longitude) || Math.abs(longitude) > 180) {
                        throw new IllegalArgumentException("Invalid location");
                    }
                    int accuracy = (int) Math.ceil(entry.getDouble("accuracy"));
                    updateLabel = TIME.format(Instant.parse(entry.getString("at"))) + " · 精度约 " + accuracy + " 米";
                    peerLat = latitude;
                    peerLon = longitude;
                    peerAccuracy = accuracy;
                    String point = String.format(Locale.ROOT, "%.5f°, %.5f°", peerLat, peerLon);
                    showAddress(point);
                    when.setText("更新于 " + updateLabel);
                    preview.showPoint(peerLat, peerLon, peerAccuracy);
                    mapFooter.setVisibility(VISIBLE);
                } catch (Exception invalid) { clearPeer("位置暂时无法显示"); }
            });
        });
    }

    private void clearPeer(String message) {
        addressPoint = "";
        address = "";
        updateLabel = "";
        position.setText("");
        when.setText("");
        preview.showEmpty(message);
        mapFooter.setVisibility(GONE);
    }

    private void showAddress(String point) {
        if (point.equals(addressPoint)) {
            position.setText(address.isEmpty() ? point : address);
            return;
        }
        addressPoint = point;
        address = "";
        position.setText(point);
        if (!Geocoder.isPresent()) return;
        String credential = session;
        double latitude = peerLat, longitude = peerLon;
        ADDRESSES.execute(() -> {
            try {
                List<Address> found = new Geocoder(activity.getApplicationContext(), Locale.SIMPLIFIED_CHINESE)
                        .getFromLocation(latitude, longitude, 1);
                if (found == null || found.isEmpty()) return;
                Address first = found.get(0);
                String line = first.getAddressLine(0);
                if (line == null || line.trim().isEmpty()) {
                    LinkedHashSet<String> parts = new LinkedHashSet<>();
                    for (String part : new String[]{first.getAdminArea(), first.getLocality(), first.getSubLocality(), first.getThoroughfare()}) {
                        if (part != null && !part.trim().isEmpty()) parts.add(part);
                    }
                    line = String.join(" ", parts);
                }
                String result = line.trim();
                main.post(() -> {
                    if (destroyed || result.isEmpty() || !credential.equals(session) || !point.equals(addressPoint)) return;
                    address = result;
                    if (foreground && viewing) position.setText(result);
                });
            } catch (Exception unavailable) {
                // Some devices ship without a geocoder or cannot resolve an offline location.
            }
        });
    }

    private void showDetails() {
        String details = address.isEmpty() ? addressPoint : address + "\n" + addressPoint;
        AlertDialog dialog = new AlertDialog.Builder(activity)
                .setTitle(MainActivity.PEER_NAME + "的位置")
                .setMessage(details + "\n" + when.getText())
                .setPositiveButton("关闭", null)
                .show();
        TextView message = dialog.findViewById(android.R.id.message);
        if (message != null) message.setTextIsSelectable(true);
    }

    private void map() {
        Uri amap = Uri.parse("androidamap://viewMap").buildUpon()
                .appendQueryParameter("sourceApplication", "heart-note")
                .appendQueryParameter("poiname", MainActivity.PEER_NAME + "的位置")
                .appendQueryParameter("lat", String.format(Locale.US, "%.7f", peerLat))
                .appendQueryParameter("lon", String.format(Locale.US, "%.7f", peerLon))
                .appendQueryParameter("dev", "1")
                .build();
        try {
            activity.startActivity(new Intent(Intent.ACTION_VIEW, amap).setPackage("com.autonavi.minimap"));
            return;
        } catch (ActivityNotFoundException | SecurityException unavailable) {
            // Other map apps can handle the platform's geo URI.
        }
        String point = String.format(Locale.US, "%.7f,%.7f", peerLat, peerLon);
        Uri target = Uri.parse("geo:" + point + "?q=" + Uri.encode(point + "(" + MainActivity.PEER_NAME + ")"));
        try { activity.startActivity(new Intent(Intent.ACTION_VIEW, target)); }
        catch (ActivityNotFoundException | SecurityException unavailable) {
            if (!preview.openExternal()) {
                Toast.makeText(activity, "手机上没有可用的地图应用", Toast.LENGTH_SHORT).show();
            }
        }
    }

    private void refreshSettings() {
        boolean allowed = sharing.allowed();
        toggle.setEnabled(!session.isEmpty());
        toggle.setText(allowed ? "关闭并清除我的位置" : "允许对方查看我的位置");
        background.setVisibility(allowed ? VISIBLE : GONE);
        background.setText(sharing.backgroundAllowed() ? "停止后台位置更新" : "允许后台位置更新");
        String detailText = "仅在你允许后，心上铃才会更新本机位置。";
        if (session.isEmpty()) detailText = "配对后可开启本机定位。";
        else if (sharing.pendingClear()) detailText = "已停止定位，联网后将清除上次位置。";
        else if (allowed && sharing.inBackgroundMode()) detailText = "切到后台后也会更新本机位置。";
        else if (allowed && sharing.listening()) detailText = "使用心上铃时会更新本机位置。";
        else if (allowed) detailText = "正在等待系统定位服务。";
        detail.setText(detailText);
    }

    void destroy() {
        destroyed = true;
        preview.clearPoint();
        if (foreground) sharing.configure(session, false, false);
        main.removeCallbacks(tick);
    }
}

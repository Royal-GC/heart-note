package fun.royalgc.heartnote;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.location.Address;
import android.location.Geocoder;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.widget.LinearLayout;
import android.widget.ScrollView;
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

final class LocationPage extends ScrollView {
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
    private final TextView coordinates;
    private final TextView when;
    private final PartnerMap preview;
    private final TextView openMap;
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
    private String addressPoint = "";
    private String address = "";
    private final Runnable tick = this::tick;

    LocationPage(Activity activity) {
        super(activity);
        this.activity = activity;
        style = new HeartStyle(activity);
        sharing = LocationSharing.get(activity);
        setBackgroundColor(HeartStyle.PAPER);
        LinearLayout page = style.column();
        int margin = style.dp(16);
        page.setPadding(margin, style.dp(9), margin, margin);
        addView(page);
        LinearLayout heading = new LinearLayout(activity);
        heading.setGravity(android.view.Gravity.CENTER_VERTICAL);
        TextView title = style.pageTitle(MainActivity.PEER_NAME + "的位置");
        title.setCompoundDrawables(style.icon(R.drawable.hn_location, 18, HeartStyle.WINE), null, null, null);
        title.setCompoundDrawablePadding(style.dp(6));
        heading.addView(title, new LinearLayout.LayoutParams(0, -2, 1));
        TextView refresh = style.compactButton("刷新", false, () -> {
            sharing.refresh();
            if (!session.isEmpty() && !fetching) fetch();
        });
        refresh.setMinWidth(style.dp(48));
        heading.addView(refresh);
        style.add(page, heading, 0);
        LinearLayout card = card();
        position = style.label("", 17, HeartStyle.INK);
        style.add(card, position, 0);
        coordinates = style.label("", 13, HeartStyle.MUTED);
        coordinates.setTextIsSelectable(true);
        style.add(card, coordinates, 4);
        when = style.label("", 13, HeartStyle.MUTED);
        style.add(card, when, 4);
        preview = new PartnerMap(activity, style);
        style.add(card, preview, 12);
        openMap = style.button("用手机地图打开", false, this::map);
        style.add(card, openMap, 8);
        style.add(page, card, 8);
        clearPeer("对方还没有位置记录");
        settings = card();
        style.add(settings, style.sectionTitle("位置"), 0);
        detail = style.label("", 13, HeartStyle.MUTED);
        style.add(settings, detail, 6);
        toggle = style.button("", false, this::changePermission);
        style.add(settings, toggle, 9);
        background = style.button("", false, this::changeBackground);
        style.add(settings, background, 7);
        refreshSettings();
    }

    private LinearLayout card() {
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
                    if (message.isEmpty() || openMap.getVisibility() != VISIBLE) {
                        clearPeer(message.isEmpty() ? "对方还没有位置记录" : message);
                    } else {
                        preview.showPoint(peerLat, peerLon);
                        if (!when.getText().toString().endsWith(message)) when.append(" · " + message);
                    }
                    return;
                }
                try {
                    peerLat = entry.getDouble("lat");
                    peerLon = entry.getDouble("lon");
                    if (!Double.isFinite(peerLat) || Math.abs(peerLat) > 90
                            || !Double.isFinite(peerLon) || Math.abs(peerLon) > 180) {
                        throw new IllegalArgumentException("Invalid location");
                    }
                    String point = String.format(Locale.ROOT, "%.5f°, %.5f°", peerLat, peerLon);
                    coordinates.setText(point);
                    showAddress(point);
                    int accuracy = (int) Math.ceil(entry.getDouble("accuracy"));
                    when.setText("更新于 " + TIME.format(Instant.parse(entry.getString("at"))) + " · 精度约 " + accuracy + " 米");
                    preview.showPoint(peerLat, peerLon);
                    openMap.setVisibility(VISIBLE);
                } catch (Exception invalid) { clearPeer("位置暂时无法显示"); }
            });
        });
    }

    private void clearPeer(String message) {
        addressPoint = "";
        address = "";
        position.setText(message);
        coordinates.setVisibility(GONE);
        when.setText("");
        preview.clearPoint();
        openMap.setVisibility(GONE);
    }

    private void showAddress(String point) {
        if (point.equals(addressPoint)) {
            position.setText(address.isEmpty() ? point : address);
            coordinates.setVisibility(address.isEmpty() ? GONE : VISIBLE);
            return;
        }
        addressPoint = point;
        address = "";
        position.setText(point);
        coordinates.setVisibility(GONE);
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
                    if (foreground && viewing) {
                        position.setText(result);
                        coordinates.setVisibility(VISIBLE);
                    }
                });
            } catch (Exception unavailable) {
                // Some devices ship without a geocoder or cannot resolve an offline location.
            }
        });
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
        catch (ActivityNotFoundException unavailable) {
            Toast.makeText(activity, "手机上没有地图应用，可以在此页加载高德地图", Toast.LENGTH_SHORT).show();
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

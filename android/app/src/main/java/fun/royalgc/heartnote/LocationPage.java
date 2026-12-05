package fun.royalgc.heartnote;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Address;
import android.location.Geocoder;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.List;
import java.util.LinkedHashSet;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

final class LocationPage extends ScrollView implements LocationListener {
    static final int REQUEST_PERMISSION = 57;
    // Keep writes and revocations ordered even when Android recreates the Activity.
    private static final ExecutorService NETWORK = Executors.newSingleThreadExecutor();
    private static final ExecutorService ADDRESSES = Executors.newSingleThreadExecutor();
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("M月d日 HH:mm", Locale.CHINA)
            .withZone(ZoneId.systemDefault());
    private final Activity activity;
    private final HeartStyle style;
    private final LocationManager manager;
    private final SharedPreferences prefs;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final TextView position;
    private final TextView coordinates;
    private final TextView when;
    private final PartnerMap preview;
    private final TextView openMap;
    private final TextView detail;
    private final TextView toggle;
    private final LinearLayout settings;
    private String session = "";
    private String key = "";
    private boolean foreground;
    private boolean viewing;
    private boolean listening;
    private boolean clearing;
    private boolean fetching;
    private boolean destroyed;
    private long lastFix;
    private double peerLat, peerLon;
    private String addressPoint = "";
    private String address = "";
    private final Runnable tick = this::tick;

    LocationPage(Activity activity) {
        super(activity);
        this.activity = activity;
        style = new HeartStyle(activity);
        prefs = HeartApi.settings(activity);
        manager = activity.getSystemService(LocationManager.class);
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
        TextView refresh = style.compactButton("刷新", false, () -> { if (!session.isEmpty() && !fetching) fetch(); });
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
    private boolean allowed() { return !key.isEmpty() && prefs.getBoolean(key, false); }
    private boolean pendingClear() { return !key.isEmpty() && prefs.getBoolean(key + "-clear", false); }
    private boolean granted() {
        return activity.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    void updateSession(String token, boolean active, boolean pageShown) {
        if (destroyed || session.equals(token) && foreground == active && viewing == pageShown) return;
        if (!session.equals(token)) {
            stopListening();
            session = token;
            key = token.isEmpty() ? "" : "location-" + UUID.nameUUIDFromBytes(token.getBytes(StandardCharsets.UTF_8));
            clearPeer(token.isEmpty() ? "配对后可查看对方的位置" : "正在读取位置…");
        }
        foreground = active;
        viewing = pageShown;
        if (!viewing) preview.clearPoint();
        preview.setActive(active && pageShown);
        if (!active) stopListening();
        else if (allowed() && !granted()) disable();
        tick();
    }

    private void changePermission() {
        if (session.isEmpty()) return;
        if (allowed()) {
            disable();
            tick();
            return;
        }
        new AlertDialog.Builder(activity).setTitle("允许对方查看我的位置？")
                .setMessage("开启后，使用心上铃期间会更新你的位置，供" + MainActivity.PEER_NAME + "查看。关闭会清除已上传的位置。")
                .setNegativeButton("取消", null).setPositiveButton("允许", (dialog, button) -> {
                    if (granted()) enable();
                    else activity.requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION}, REQUEST_PERMISSION);
                }).show();
    }

    void permissionResult() {
        if (granted() && !session.isEmpty()) enable();
        else Toast.makeText(activity, "本机定位未开启，仍可查看对方的位置", Toast.LENGTH_SHORT).show();
    }

    private void enable() {
        prefs.edit().putBoolean(key, true).remove(key + "-clear").apply();
        tick();
    }

    private void disable() {
        prefs.edit().putBoolean(key, false).putBoolean(key + "-clear", true).apply();
        stopListening();
        clearRemote();
        refreshSettings();
    }

    private void tick() {
        main.removeCallbacks(tick);
        if (destroyed || session.isEmpty() || !foreground) {
            refreshSettings();
            return;
        }
        if (pendingClear()) clearRemote();
        if (allowed() && granted()) startListening();
        if (viewing && !fetching) fetch();
        refreshSettings();
        if (viewing || allowed() || pendingClear()) main.postDelayed(tick, 20000);
    }

    private void startListening() {
        if (listening || manager == null) return;
        for (String provider : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) {
            try {
                if (manager.isProviderEnabled(provider)) {
                    manager.requestLocationUpdates(provider, 15000, 0, this, Looper.getMainLooper());
                    listening = true;
                }
            } catch (IllegalArgumentException | SecurityException ignored) {
                // Approximate-only permission can still use the network provider.
            }
        }
    }

    private void stopListening() {
        if (listening) manager.removeUpdates(this);
        listening = false;
        lastFix = 0;
    }

    @Override public void onLocationChanged(Location fix) {
        long now = SystemClock.elapsedRealtime();
        if (!foreground || !allowed() || !granted() || !fix.hasAccuracy() || fix.getAccuracy() < 0
                || now - fix.getElapsedRealtimeNanos() / 1_000_000 > 120000
                || lastFix != 0 && now - lastFix < 12000) return;
        lastFix = now;
        String credential = session, consent = key;
        NETWORK.execute(() -> {
            if (!prefs.getBoolean(consent, false)) return;
            try {
                JSONObject body = new JSONObject().put("lat", fix.getLatitude()).put("lon", fix.getLongitude())
                        .put("accuracy", (double) fix.getAccuracy());
                HeartApi.request("/location", credential, body);
            } catch (Exception ignored) {
                // A fresh foreground fix will retry this update.
            }
        });
    }

    @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
    @Override public void onProviderEnabled(String provider) {}
    @Override public void onProviderDisabled(String provider) {
        stopListening();
        if (foreground && allowed() && granted()) startListening();
        refreshSettings();
    }

    private void clearRemote() {
        if (clearing || !pendingClear()) return;
        clearing = true;
        String credential = session, consent = key;
        NETWORK.execute(() -> {
            try {
                if (prefs.getBoolean(consent + "-clear", false)) {
                    HeartApi.request("/location", credential, new JSONObject().put("sharing", false));
                    prefs.edit().remove(consent + "-clear").apply();
                }
            } catch (Exception ignored) {
                // Keep the revocation across process death and retry when online.
            }
            main.post(() -> { clearing = false; if (!destroyed) refreshSettings(); });
        });
    }

    private void fetch() {
        String credential = session;
        fetching = true;
        NETWORK.execute(() -> {
            JSONObject peer = null;
            String error = "";
            try { peer = HeartApi.request("/location", credential, null).optJSONObject("peer"); }
            catch (Exception problem) { error = "位置暂时无法更新，请稍后再试"; }
            JSONObject entry = peer;
            String message = error;
            main.post(() -> {
                fetching = false;
                if (destroyed || !session.equals(credential) || !foreground || !viewing) return;
                if (entry == null) { clearPeer(message.isEmpty() ? "对方还没有位置记录" : message); return; }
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
        String point = String.format(Locale.US, "%.7f,%.7f", peerLat, peerLon);
        Uri target = Uri.parse("geo:" + point + "?q=" + Uri.encode(point + "(" + MainActivity.PEER_NAME + ")"));
        try { activity.startActivity(new Intent(Intent.ACTION_VIEW, target)); }
        catch (ActivityNotFoundException unavailable) {
            Toast.makeText(activity, "手机上没有地图应用，可以在此页加载高德地图", Toast.LENGTH_SHORT).show();
        }
    }

    private void refreshSettings() {
        toggle.setEnabled(!session.isEmpty());
        toggle.setText(allowed() ? "关闭并清除我的位置" : "允许对方查看我的位置");
        detail.setText(session.isEmpty() ? "配对后可开启本机定位。" : pendingClear() ? "已停止定位，联网后将清除上次位置。"
                : allowed() ? (listening || !foreground ? "本机已允许，仅在使用心上铃时更新。" : "本机定位服务未开启。")
                : "仅在你允许后，使用心上铃时才会更新本机位置。");
    }

    void destroy() {
        destroyed = true;
        preview.clearPoint();
        stopListening();
        main.removeCallbacks(tick);
    }
}

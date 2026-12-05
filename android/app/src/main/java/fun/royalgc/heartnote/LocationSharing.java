package fun.royalgc.heartnote;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashSet;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

final class LocationSharing implements LocationListener {
    private static LocationSharing instance;
    private final Context context;
    private final LocationManager manager;
    private final SharedPreferences prefs;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private final Runnable send = this::flush;
    private final LinkedHashSet<String> providers = new LinkedHashSet<>();
    private String session = "";
    private String key = "";
    private boolean foreground;
    private LocationService service;
    private boolean serviceStarting;
    private boolean writing;
    private long seekingSince;
    private long sentAt;
    private float sentAccuracy = Float.POSITIVE_INFINITY;
    private Location latest;

    static LocationSharing get(Context context) {
        if (instance == null) instance = new LocationSharing(context.getApplicationContext());
        return instance;
    }

    private LocationSharing(Context context) {
        this.context = context;
        manager = context.getSystemService(LocationManager.class);
        prefs = HeartApi.settings(context);
    }

    void configure(String token, boolean active, boolean fresh) {
        if (!session.equals(token)) {
            stopService();
            stopUpdates();
            session = token;
            key = token.isEmpty() ? "" : "location-" + UUID.nameUUIDFromBytes(token.getBytes(StandardCharsets.UTF_8));
        }
        foreground = active;
        if (foreground && allowed() && !granted()) setSharing(false);
        else reconcile(fresh && foreground);
    }

    boolean allowed() { return !key.isEmpty() && prefs.getBoolean(key, false); }
    boolean backgroundAllowed() { return allowed() && prefs.getBoolean(key + "-background", false); }
    boolean pendingClear() { return !key.isEmpty() && prefs.getBoolean(key + "-clear", false); }
    boolean listening() { return !providers.isEmpty(); }
    boolean inBackgroundMode() { return service != null || serviceStarting; }
    boolean granted() {
        return context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || hasFinePermission();
    }

    private boolean hasFinePermission() {
        return context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    void setSharing(boolean value) {
        if (key.isEmpty()) return;
        SharedPreferences.Editor change = prefs.edit().putBoolean(key, value);
        if (!value) change.remove(key + "-background").putBoolean(key + "-clear", true);
        change.apply();
        reconcile(value);
    }

    void setBackground(boolean value) {
        if (key.isEmpty() || value && !allowed()) return;
        prefs.edit().putBoolean(key + "-background", value).apply();
        reconcile(false);
    }

    boolean canRunService() { return backgroundAllowed() && granted() && locationEnabled(); }

    void startBackground(LocationService owner) {
        serviceStarting = false;
        service = owner;
        reconcile(false);
    }

    void stopBackground(LocationService owner) {
        if (service == owner) service = null;
        serviceStarting = false;
        refreshUpdates(false);
    }

    private boolean locationEnabled() {
        if (manager == null) return false;
        if (Build.VERSION.SDK_INT >= 28) return manager.isLocationEnabled();
        return manager.isProviderEnabled(LocationManager.GPS_PROVIDER) || manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
    }

    void recheck() { if (foreground) reconcile(false); }

    void refresh() {
        if (foreground && allowed() && SystemClock.elapsedRealtime() - seekingSince > 1800) reconcile(true);
    }

    private void reconcile(boolean fresh) {
        if (!canRunService()) {
            if (inBackgroundMode()) stopService();
        } else if (foreground && !inBackgroundMode()) {
            try {
                serviceStarting = true;
                context.startForegroundService(new Intent(context, LocationService.class));
            } catch (IllegalStateException | SecurityException unavailable) {
                serviceStarting = false;
            }
        }
        refreshUpdates(fresh);
        flush();
    }

    private void stopService() {
        service = null;
        serviceStarting = false;
        context.stopService(new Intent(context, LocationService.class));
    }

    private boolean canCollect() {
        return allowed() && granted() && (foreground || service != null && backgroundAllowed());
    }

    private void refreshUpdates(boolean fresh) {
        if (!canCollect() || manager == null) {
            stopUpdates();
            return;
        }
        if (fresh) {
            stopUpdates();
            seekingSince = SystemClock.elapsedRealtime();
        }
        String[] candidates = {LocationManager.FUSED_PROVIDER, LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER};
        for (String provider : candidates) {
            if (providers.contains(provider)) continue;
            try {
                if (!manager.isProviderEnabled(provider)) continue;
                manager.requestLocationUpdates(provider, 10_000, 0, this, Looper.getMainLooper());
                providers.add(provider);
                Location cached = manager.getLastKnownLocation(provider);
                if (cached != null) onLocationChanged(cached);
            } catch (IllegalArgumentException | SecurityException ignored) {
                // Approximate-only permission and some devices expose fewer providers.
            }
        }
    }

    private void stopUpdates() {
        if (!providers.isEmpty()) {
            manager.removeUpdates(this);
            providers.clear();
        }
        latest = null;
        main.removeCallbacks(send);
        sentAt = 0;
        sentAccuracy = Float.POSITIVE_INFINITY;
    }

    @Override public void onLocationChanged(Location fix) {
        if (!canCollect() || !fix.hasAccuracy() || !Float.isFinite(fix.getAccuracy())
                || fix.getAccuracy() < 0 || fix.getAccuracy() > 100_000
                || Math.abs(age(fix)) > 15_000) return;
        if (latest != null && (fix.getElapsedRealtimeNanos() < latest.getElapsedRealtimeNanos()
                || latest.getAccuracy() <= 100 && fix.getAccuracy() > latest.getAccuracy() * 2)) return;
        if (sentAt != 0 && SystemClock.elapsedRealtime() - sentAt < 120_000
                && sentAccuracy <= 100 && fix.getAccuracy() > Math.max(100, sentAccuracy * 3)) return;
        latest = fix;
        flush();
    }

    private static long age(Location location) {
        return SystemClock.elapsedRealtime() - location.getElapsedRealtimeNanos() / 1_000_000;
    }

    @Override public void onStatusChanged(String provider, int status, Bundle extras) {}

    @Override public void onProviderEnabled(String provider) { reconcile(true); }

    @Override public void onProviderDisabled(String provider) {
        stopUpdates();
        reconcile(true);
    }

    private void flush() {
        main.removeCallbacks(send);
        if (writing || session.isEmpty()) return;
        boolean clearing = foreground && pendingClear();
        Location fix = latest;
        if (!clearing) {
            if (!canCollect() || fix == null) return;
            if (Math.abs(age(fix)) > 45_000) { latest = null; return; }
            boolean improving = fix.getAccuracy() <= 100 && fix.getAccuracy() * 2 < sentAccuracy;
            long now = SystemClock.elapsedRealtime();
            long spacing = foreground ? 15_000 : 45_000;
            long remaining = improving || sentAt == 0 ? 0 : spacing - (now - sentAt);
            boolean waitForGps = foreground && hasFinePermission() && fix.getAccuracy() > 100;
            long delay = Math.max(remaining, waitForGps ? 3_000 - (now - seekingSince) : 0);
            if (delay > 0) { main.postDelayed(send, delay); return; }
        }

        writing = true;
        if (!clearing) latest = null;
        String token = session, consent = key;
        network.execute(() -> {
            boolean failed = false, invalid = false;
            try {
                if (token.equals(prefs.getString(HeartApi.TOKEN, ""))) {
                    if (clearing) {
                        HeartApi.request("/location", token, new JSONObject().put("sharing", false));
                        prefs.edit().remove(consent + "-clear").apply();
                    } else if (prefs.getBoolean(consent, false) && granted()) {
                        JSONObject body = new JSONObject().put("lat", fix.getLatitude()).put("lon", fix.getLongitude())
                                .put("accuracy", (double) fix.getAccuracy());
                        HeartApi.request("/location", token, body);
                    }
                }
            } catch (Exception offline) {
                failed = true;
                if (offline instanceof HeartApi.ApiException) {
                    HeartApi.ApiException api = (HeartApi.ApiException) offline;
                    invalid = api.status == 401 || "not_paired".equals(api.code);
                }
            }
            boolean retry = failed, invalidPair = invalid;
            main.post(() -> {
                writing = false;
                if (session.equals(token)) {
                    if (invalidPair) { configure("", foreground, false); return; }
                    if (retry) {
                        if (!clearing && canCollect() && latest == null) latest = fix;
                        main.postDelayed(send, 8_000);
                        return;
                    }
                    if (!clearing && fix != null) {
                        sentAt = SystemClock.elapsedRealtime();
                        sentAccuracy = fix.getAccuracy();
                    }
                }
                flush();
            });
        });
    }
}

package fun.royalgc.heartnote;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import org.json.JSONArray;
import org.json.JSONObject;

public final class BellService extends Service {
    private static final String SERVICE_CHANNEL = "mailbox";
    static final String LETTER_CHANNEL = "letters";
    private static final int SERVICE_NOTIFICATION = 1000;
    private static final int LETTER_NOTIFICATION = 1001;
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile boolean running;
    private static volatile boolean active;
    private Thread worker;

    static void channels(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        NotificationChannel service = new NotificationChannel(SERVICE_CHANNEL, "收信状态", NotificationManager.IMPORTANCE_LOW);
        service.setShowBadge(false);
        manager.createNotificationChannel(service);
        NotificationChannel letter = new NotificationChannel(LETTER_CHANNEL, "对方的新信", NotificationManager.IMPORTANCE_HIGH);
        letter.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        manager.createNotificationChannel(letter);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        channels(this);
        Notification status = notification(SERVICE_CHANNEL, "心上铃正在收信", "点这里打开信箱")
                .setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false).build();
        startForeground(SERVICE_NOTIFICATION, status);
        active = true;
        if (!HeartApi.settings(this).getBoolean(HeartApi.BACKGROUND, false)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (worker == null) {
            running = true;
            worker = new Thread(this::receive, "heart-note-inbox");
            worker.start();
        }
        return START_STICKY;
    }

    private void receive() {
        SharedPreferences preferences = HeartApi.settings(this);
        String token = preferences.getString(HeartApi.TOKEN, "");
        if (token.isEmpty()) {
            main.post(this::stopSelf);
            return;
        }
        long cursor = preferences.getLong(HeartApi.NOTIFIED, -1);
        while (running && preferences.getBoolean(HeartApi.BACKGROUND, false)) {
            try {
                boolean first = cursor < 0;
                String path = first ? "/messages" : "/messages?after=" + cursor + "&wait=22";
                JSONObject page = HeartApi.request(path, token, null);
                JSONArray messages = page.getJSONArray("messages");
                if (!running || !token.equals(preferences.getString(HeartApi.TOKEN, ""))) return;
                JSONObject state = page.optJSONObject("state");
                long readThrough = state == null ? -1 : state.optLong("ownRead", -1);
                int incoming = 0;
                JSONObject latest = null;
                cursor = Math.max(0, cursor);
                for (int index = 0; index < messages.length(); index++) {
                    JSONObject message = messages.getJSONObject(index);
                    long sequence = message.getLong("seq");
                    if ((!first || readThrough >= 0) && sequence > Math.max(cursor, readThrough) && !message.getBoolean("mine") && !"retracted".equals(message.optString("kind"))) {
                        incoming++;
                        latest = message;
                    }
                    cursor = Math.max(cursor, sequence);
                }
                if (latest != null && !MainActivity.visible && preferences.getBoolean(HeartApi.BACKGROUND, false)) announce(latest, incoming);
                preferences.edit().putLong(HeartApi.NOTIFIED, cursor).apply();
            } catch (HeartApi.ApiException error) {
                if (error.status == 401) {
                    preferences.edit().putBoolean(HeartApi.BACKGROUND, false).apply();
                    main.post(this::stopSelf);
                    return;
                }
                if (!pause()) return;
            } catch (Exception error) {
                if (!pause()) return;
            }
        }
    }

    private boolean pause() {
        try {
            Thread.sleep(5500);
            return running;
        } catch (InterruptedException stopped) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private void announce(JSONObject message, int count) {
        String kind = message.optString("kind");
        if ("retracted".equals(kind)) return;
        boolean hide = HeartApi.settings(this).getBoolean(HeartApi.PRIVATE_NOTIFY, false);
        String text = hide ? "打开信箱查看" : count > 1 ? "对方寄来了 " + count + " 条消息" :
                "note".equals(kind) ? "对方寄来一条消息" : "photo".equals(kind) ? "对方发来一张照片"
                        : "voice".equals(kind) ? "对方发来一条语音" : HeartApi.caption(message);
        Notification privateVersion = notification(LETTER_CHANNEL, "心上铃", "收到一条新消息")
                .setVisibility(Notification.VISIBILITY_PUBLIC).build();
        Notification bell = notification(LETTER_CHANNEL, "心上铃 · 收到新信", text)
                .setCategory(Notification.CATEGORY_MESSAGE).setPublicVersion(privateVersion).setAutoCancel(true).build();
        getSystemService(NotificationManager.class).notify(LETTER_NOTIFICATION, bell);
    }

    static boolean isActive() { return active; }

    static void clearLetter(Context context) {
        context.getSystemService(NotificationManager.class).cancel(LETTER_NOTIFICATION);
    }

    private Notification.Builder notification(String channel, String title, String text) {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra(MainActivity.OPEN_CHAT, true);
        PendingIntent target = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(this, channel).setContentTitle(title).setContentText(text)
                .setSmallIcon(R.drawable.bell).setColor(0xFFAC4262).setContentIntent(target)
                .setVisibility(Notification.VISIBILITY_PRIVATE);
    }

    @Override public void onDestroy() {
        active = false;
        running = false;
        if (worker != null) worker.interrupt();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}

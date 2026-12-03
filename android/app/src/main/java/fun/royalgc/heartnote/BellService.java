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
    private static final String LETTER_CHANNEL = "letters";
    private static final int SERVICE_NOTIFICATION = 1000;
    private static final int LETTER_NOTIFICATION = 1001;
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile boolean running;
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
                JSONArray messages = HeartApi.request(path, token, null).getJSONArray("messages");
                if (!running) return;
                int incoming = 0;
                JSONObject latest = null;
                cursor = Math.max(0, cursor);
                for (int index = 0; index < messages.length(); index++) {
                    JSONObject message = messages.getJSONObject(index);
                    long sequence = message.getLong("seq");
                    if (!first && sequence > cursor && !message.getBoolean("mine")) {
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
        String text = count > 1 ? "对方给你寄来了 " + count + " 条消息" :
                "note".equals(message.optString("kind")) ? "对方给你寄来一封短笺" : HeartApi.caption(message);
        Notification bell = notification(LETTER_CHANNEL, "心上铃 · 收到新信", text)
                .setCategory(Notification.CATEGORY_MESSAGE).setAutoCancel(true).build();
        getSystemService(NotificationManager.class).notify(LETTER_NOTIFICATION, bell);
    }

    private Notification.Builder notification(String channel, String title, String text) {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent target = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(this, channel).setContentTitle(title).setContentText(text)
                .setSmallIcon(R.drawable.bell).setColor(0xFFAC4262).setContentIntent(target)
                .setVisibility(Notification.VISIBILITY_PRIVATE);
    }

    @Override public void onDestroy() {
        running = false;
        if (worker != null) worker.interrupt();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}

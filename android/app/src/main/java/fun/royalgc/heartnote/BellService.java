package fun.royalgc.heartnote;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.service.notification.StatusBarNotification;
import org.json.JSONArray;
import org.json.JSONObject;

public final class BellService extends Service {
    private static final String SERVICE_CHANNEL = "mailbox";
    static final String LETTER_CHANNEL = "letters";
    private static final String UNREAD_CHANNEL = "unread";
    private static final int SERVICE_NOTIFICATION = 1000;
    private static final int LETTER_NOTIFICATION = 1001;
    private static final int UNREAD_NOTIFICATION = 1002;
    // Activity and service share their notification state on the main looper.
    private static String notificationSession = "";
    private static long notificationVersion = -1;
    private static long readThrough;
    private static int unreadCount;
    private static int displayedCount = -1;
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
        letter.setShowBadge(true);
        manager.createNotificationChannel(letter);
        NotificationChannel unread = new NotificationChannel(UNREAD_CHANNEL, "聊天未读", NotificationManager.IMPORTANCE_LOW);
        unread.setShowBadge(true);
        unread.setSound(null, null);
        unread.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        manager.createNotificationChannel(unread);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        channels(this);
        Notification status = notification(this, SERVICE_CHANNEL, "心上铃正在收信", "点这里打开信箱")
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
        long version = -1;
        while (running && preferences.getBoolean(HeartApi.BACKGROUND, false)) {
            try {
                String path = cursor < 0 ? "/messages" : "/messages?after=" + cursor + "&wait=22"
                        + (version >= 0 ? "&state=" + version : "");
                JSONObject page = HeartApi.request(path, token, null);
                JSONArray messages = page.getJSONArray("messages");
                if (!running || !token.equals(preferences.getString(HeartApi.TOKEN, ""))) return;
                JSONObject state = page.optJSONObject("state");
                if (state != null) version = Math.max(version, state.optLong("version", -1));
                cursor = Math.max(0, cursor);
                for (int index = 0; index < messages.length(); index++) {
                    cursor = Math.max(cursor, messages.getJSONObject(index).getLong("seq"));
                }
                main.post(() -> {
                    if (running && preferences.getBoolean(HeartApi.BACKGROUND, false)) {
                        syncInbox(this, token, state, messages);
                    }
                });
            } catch (HeartApi.ApiException error) {
                if (error.status == 401) {
                    main.post(() -> {
                        if (token.equals(preferences.getString(HeartApi.TOKEN, ""))) {
                            preferences.edit().putBoolean(HeartApi.BACKGROUND, false).apply();
                            clearSession(this);
                        }
                        stopSelf();
                    });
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

    static boolean canNotify(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        NotificationChannel channel = manager.getNotificationChannel(LETTER_CHANNEL);
        return (Build.VERSION.SDK_INT < 33 || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)
                && manager.areNotificationsEnabled() && (channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE);
    }

    static void syncInbox(Context context, String token, JSONObject state, JSONArray messages) {
        SharedPreferences preferences = HeartApi.settings(context);
        if (token.isEmpty() || !token.equals(preferences.getString(HeartApi.TOKEN, ""))) return;
        if (!notificationSession.equals(token)) {
            if (!notificationSession.isEmpty()) clearSession(context);
            notificationSession = token;
        }
        if (state != null && state.has("unread") && state.optLong("version", -1) >= notificationVersion) {
            notificationVersion = state.optLong("version", -1);
            readThrough = Math.max(readThrough, state.optLong("ownRead"));
            unreadCount = Math.max(0, state.optInt("unread"));
        }
        JSONObject incoming = null;
        if (messages != null) {
            long alreadySeen = preferences.getLong(HeartApi.NOTIFIED, -1);
            long newest = Math.max(0, alreadySeen);
            long newestIncoming = Math.max(alreadySeen, readThrough);
            for (int index = 0; index < messages.length(); index++) {
                JSONObject message = messages.optJSONObject(index);
                if (message == null) continue;
                long seq = message.optLong("seq");
                newest = Math.max(newest, seq);
                if (seq > newestIncoming && !message.optBoolean("mine") && !"retracted".equals(message.optString("kind"))) {
                    newestIncoming = seq;
                    incoming = message;
                }
            }
            if (newest > alreadySeen) preferences.edit().putLong(HeartApi.NOTIFIED, newest).apply();
            if (alreadySeen < 0) incoming = null;
        }
        displayUnread(context, MainActivity.visible ? null : incoming);
    }

    private static void displayUnread(Context context, JSONObject incoming) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (!canNotify(context)) {
            if (displayedCount > 0) cancelUnread(manager);
            displayedCount = -1;
            return;
        }
        if (incoming == null && displayedCount == unreadCount) return;
        displayedCount = unreadCount;
        if (unreadCount == 0) {
            cancelUnread(manager);
            return;
        }

        boolean alert = incoming != null;
        boolean updatingLetter = !alert && hasLetter(manager);
        String channel = alert || updatingLetter ? LETTER_CHANNEL : UNREAD_CHANNEL;
        int id = alert || updatingLetter ? LETTER_NOTIFICATION : UNREAD_NOTIFICATION;
        boolean hide = HeartApi.settings(context).getBoolean(HeartApi.PRIVATE_NOTIFY, false);
        String text = unreadCount + " 条未读消息";
        if (alert && unreadCount == 1 && !hide) {
            String kind = incoming.optString("kind");
            switch (kind) {
                case "photo": text = "对方发来一张照片"; break;
                case "voice": text = "对方发来一条语音"; break;
                case "miss": text = "对方发来一声「想你了」"; break;
                default: text = "对方发来一条消息";
            }
        }
        Notification privateVersion = notification(context, channel, "心上铃", unreadCount + " 条未读消息")
                .setVisibility(Notification.VISIBILITY_PUBLIC).build();
        Notification bell = notification(context, channel, alert ? "心上铃 · 新消息" : "心上铃", text)
                .setNumber(unreadCount).setCategory(Notification.CATEGORY_MESSAGE).setPublicVersion(privateVersion)
                .setOnlyAlertOnce(!alert).build();
        manager.notify(id, bell);
        manager.cancel(id == LETTER_NOTIFICATION ? UNREAD_NOTIFICATION : LETTER_NOTIFICATION);
    }

    private static boolean hasLetter(NotificationManager manager) {
        for (StatusBarNotification posted : manager.getActiveNotifications()) {
            if (posted.getId() == LETTER_NOTIFICATION) return true;
        }
        return false;
    }

    private static void cancelUnread(NotificationManager manager) {
        manager.cancel(LETTER_NOTIFICATION);
        manager.cancel(UNREAD_NOTIFICATION);
    }

    static boolean isActive() { return active; }

    static void refreshPrivacy(Context context) {
        cancelUnread(context.getSystemService(NotificationManager.class));
        displayedCount = -1;
        displayUnread(context, null);
    }

    static void clearSession(Context context) {
        cancelUnread(context.getSystemService(NotificationManager.class));
        notificationSession = "";
        notificationVersion = -1;
        readThrough = 0;
        unreadCount = 0;
        displayedCount = -1;
    }

    private static Notification.Builder notification(Context context, String channel, String title, String text) {
        Intent open = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra(MainActivity.OPEN_CHAT, true);
        PendingIntent target = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(context, channel).setContentTitle(title).setContentText(text)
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

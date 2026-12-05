package fun.royalgc.heartnote;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.os.IBinder;

public final class LocationService extends Service {
    private static final String CHANNEL = "location-sharing";
    private static final String STOP = "fun.royalgc.heartnote.STOP_BACKGROUND_LOCATION";
    private static final int NOTIFICATION = 1010;

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        LocationSharing sharing = LocationSharing.get(this);
        if (intent != null && STOP.equals(intent.getAction())) {
            sharing.setBackground(false);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!sharing.canRunService()) {
            stopSelf();
            return START_NOT_STICKY;
        }

        NotificationChannel channel = new NotificationChannel(CHANNEL, "后台位置共享", NotificationManager.IMPORTANCE_LOW);
        channel.setShowBadge(false);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);
        int pendingFlags = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
        Intent home = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent open = PendingIntent.getActivity(this, NOTIFICATION, home, pendingFlags);
        Intent stop = new Intent(this, LocationService.class).setAction(STOP);
        PendingIntent stopAction = PendingIntent.getService(this, NOTIFICATION, stop, pendingFlags);
        Notification notification = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.bell).setContentTitle("心上铃正在共享位置")
                .setContentText("切到后台后也会更新本机位置")
                .setContentIntent(open).setOngoing(true).setShowWhen(false)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .addAction(new Notification.Action.Builder(null, "停止后台更新", stopAction).build())
                .build();
        try {
            startForeground(NOTIFICATION, notification);
            sharing.startBackground(this);
        } catch (SecurityException | IllegalStateException unavailable) {
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    @Override public void onDestroy() {
        LocationSharing.get(this).stopBackground(this);
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}

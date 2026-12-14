package fun.royalgc.heartnote;

import android.content.Context;
import android.graphics.*;
import android.location.Address;
import android.location.Geocoder;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Keep the image budget of each RemoteViews update below the launcher's limit. */
final class WidgetPictures {
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final ExecutorService BACKGROUND = Executors.newFixedThreadPool(2);
    private static String imageKey = "";
    private static Bitmap image;
    private static String point = "";
    private static String label;
    private static Bitmap map;
    private static boolean rendering;
    private static int generation;
    private static final List<Runnable> mapWaiters = new ArrayList<>();

    // All access to the map and its listeners is serialized on MAIN.
    static void afterMap(Runnable done) {
        if (rendering) mapWaiters.add(done);
        else done.run();
    }

    static void stopWaiting(Runnable done) { mapWaiters.remove(done); }

    private static void finishedMap() {
        rendering = false;
        List<Runnable> completed = new ArrayList<>(mapWaiters);
        mapWaiters.clear();
        for (Runnable done : completed) done.run();
    }

    static String encodeCover(Context context, Uri uri) throws IOException {
        Bitmap full = HeartPhotos.decodeForDisplay(context.getContentResolver(), uri, 896);
        try {
            for (int edge : new int[]{896, 720, 576, 440, 320}) {
                float scale = Math.min(1f, (float) edge / Math.max(full.getWidth(), full.getHeight()));
                int w = Math.max(1, Math.round(full.getWidth() * scale));
                int h = Math.max(1, Math.round(full.getHeight() * scale));
                Bitmap resized = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                Canvas canvas = new Canvas(resized);
                canvas.drawColor(Color.WHITE);
                canvas.drawBitmap(full, null, new Rect(0, 0, w, h), new Paint(Paint.FILTER_BITMAP_FLAG));
                ByteArrayOutputStream jpg = new ByteArrayOutputStream();
                boolean ok = resized.compress(Bitmap.CompressFormat.JPEG, 80, jpg);
                resized.recycle();
                if (ok && jpg.size() <= 150 * 1024) return Base64.encodeToString(jpg.toByteArray(), Base64.NO_WRAP);
            }
            throw new IOException("Cover too large");
        } finally { full.recycle(); }
    }

    static synchronized Bitmap cover(JSONObject data) {
        String key = data == null ? "" : data.optString("coverKey");
        if (key.equals(imageKey)) return image;
        imageKey = "";
        image = null;
        if (!key.isEmpty() && data.has("coverJPEG")) {
            try {
                byte[] bytes = Base64.decode(data.optString("coverJPEG"), Base64.DEFAULT);
                BitmapFactory.Options info = new BitmapFactory.Options();
                info.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(bytes, 0, bytes.length, info);
                if (info.outWidth > 1024 || info.outHeight > 1024) return null;
                info.inJustDecodeBounds = false;
                info.inSampleSize = Math.max(info.outHeight, info.outWidth) > 670 ? 2 : 1;
                image = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, info);
                if (image != null) imageKey = key;
            } catch (IllegalArgumentException invalid) { return null; }
        }
        return image;
    }

    // Only the photograph is a bitmap. The launcher can vary the size of
    // its ImageView independently of the dimensions reported in the options.
    static Bitmap photoFrame(Bitmap source, int width, int height) {
        float scale = Math.min((float) width / source.getWidth(), (float) height / source.getHeight());
        float pixels = Math.min(2.25f, 526f / (Math.max(source.getWidth(), source.getHeight()) * scale));
        int w = Math.max(1, Math.round(source.getWidth() * scale * pixels));
        int h = Math.max(1, Math.round(source.getHeight() * scale * pixels));
        float radius = Math.min(13f * pixels, Math.min(w, h) * .12f);
        Bitmap photo = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        BitmapShader image = new BitmapShader(source, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
        Matrix matrix = new Matrix();
        matrix.setScale((float) w / source.getWidth(), (float) h / source.getHeight());
        image.setLocalMatrix(matrix);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        paint.setShader(image);
        new Canvas(photo).drawRoundRect(0, 0, w, h, radius, radius, paint);
        return photo;
    }

    static Bitmap mapFrame(Bitmap source, int w, int h) {
        float multiplier = Math.min(2.25f, 526f / Math.max(w, h));
        w = Math.max(1, Math.round(w * multiplier));
        h = Math.max(1, Math.round(h * multiplier));
        Bitmap result = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(result);
        float scale = Math.max((float) w / source.getWidth(), (float) h / source.getHeight());
        float x = (w - source.getWidth() * scale) / 2f, y = (h - source.getHeight() * scale) / 2f;
        Paint ink = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        Path clip = new Path();
        clip.addRoundRect(new RectF(0, 0, w, h), 13 * multiplier, 13 * multiplier, Path.Direction.CW);
        c.clipPath(clip);
        c.drawBitmap(source, null, new RectF(x, y, w - x, h - y), ink);
        float r = 12 * multiplier;
        ink.setColor(0x35147161); c.drawCircle(w / 2f, h / 2f, 2.1f * r, ink);
        ink.setColor(Color.WHITE); c.drawCircle(w / 2f, h / 2f, r, ink);
        ink.setColor(0xff237c69); c.drawCircle(w / 2f, h / 2f, r * .85f, ink);
        ink.setTextAlign(Paint.Align.CENTER);
        ink.setTextSize(14 * multiplier);
        ink.setColor(Color.WHITE);
        c.drawText("♥", w / 2f, h / 2f - (ink.ascent() + ink.descent()) / 2f, ink);
        String sourceLabel = "© OpenMapTiles · © OpenStreetMap";
        ink.setTextSize(Math.min(9.5f * multiplier, (w - 12) * ink.getTextSize() / ink.measureText(sourceLabel)));
        ink.setColor(0xEFFFFFFF);
        c.drawRect(0, h - 1.65f * ink.getTextSize(), w, h, ink);
        ink.setColor(0xff25403b);
        c.drawText(sourceLabel, w / 2f, h - .52f * ink.getTextSize(), ink);
        return result;
    }

    private static String key(JSONObject fix) {
        return fix == null ? "" : fix.optDouble("lat") + "/" + fix.optDouble("lon");
    }

    static Bitmap map(JSONObject fix) { return fix != null && key(fix).equals(point) ? map : null; }

    static String name(JSONObject fix) {
        if (label != null && point.equals(key(fix))) return label;
        return "已分享位置";
    }

    static void clearPlace() {
        generation++;
        point = "";
        label = null;
        map = null;
        finishedMap();
    }

    static void load(Context app, JSONObject fix, boolean wide, Runnable publish) {
        String id = key(fix);
        boolean fresh = !id.equals(point);
        if (fresh) { clearPlace(); point = id; }
        final int stamp = generation;
        double lat = fix.optDouble("lat"), lon = fix.optDouble("lon");
        if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return;
        if (fresh && Geocoder.isPresent()) BACKGROUND.execute(() -> {
            try {
                List<Address> rows = new Geocoder(app, Locale.SIMPLIFIED_CHINESE).getFromLocation(lat, lon, 1);
                if (rows == null || rows.isEmpty()) return;
                Address row = rows.get(0);
                for (String text : new String[]{row.getThoroughfare(), row.getSubLocality(), row.getLocality()}) {
                    if (text == null || text.isEmpty()) continue;
                    MAIN.post(() -> {
                        if (stamp == generation) {
                            label = text + "附近";
                            publish.run();
                        }
                    });
                    return;
                }
            } catch (IOException | RuntimeException unavailable) { /* The location page still opens. */ }
        });
        if ((wide && map == null || fresh && !Geocoder.isPresent()) && !rendering) {
            rendering = true;
            BACKGROUND.execute(() -> {
                WidgetMap.Snapshot picture = WidgetMap.draw(lat, lon);
                MAIN.post(() -> {
                    if (stamp != generation) return;
                    if (picture != null) {
                        if (label == null && picture.name != null) label = picture.name + "附近";
                        map = picture.image;
                        publish.run();
                    }
                    finishedMap();
                });
            });
        }
    }
}

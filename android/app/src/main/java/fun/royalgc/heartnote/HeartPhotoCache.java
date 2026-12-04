package fun.royalgc.heartnote;

import android.content.Context;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.Comparator;
import org.json.JSONObject;

final class HeartPhotoCache {
    private static final long CAPACITY = 96L * 1024 * 1024;
    private static HeartPhotoCache instance;

    private final File root;
    private String session = "";
    private long revision;

    private HeartPhotoCache(File cacheDirectory) {
        root = new File(cacheDirectory, "heart-photos-v1");
    }

    static synchronized HeartPhotoCache from(Context context) {
        if (instance == null) instance = new HeartPhotoCache(context.getCacheDir());
        return instance;
    }

    synchronized void useSession(String credential) {
        if (!session.equals(credential)) {
            session = credential;
            revision++;
        }
    }

    HeartPhotos.Image load(JSONObject photo, String credential) throws IOException {
        String route = HeartPhotos.photoRoute(photo);
        File entry = new File(directory(credential), storageKey(route));
        long started;
        synchronized (this) {
            checkSession(credential);
            started = revision;
            if (entry.isFile()) {
                try {
                    HeartPhotos.Image image = HeartPhotos.readFile(entry);
                    int size = photo.optInt("bytes", image.bytes.length);
                    if (image.bytes.length == size && image.mime.equals(photo.optString("mime", image.mime))) {
                        entry.setLastModified(System.currentTimeMillis());
                        return image;
                    }
                } catch (IOException ignored) {
                    // A missing or damaged entry can be downloaded again.
                }
                new AtomicFile(entry).delete();
            }
        }
        HeartPhotos.Image image = HeartPhotos.fetch(route, credential);
        synchronized (this) {
            checkSession(credential);
            if (started == revision) store(entry, image);
        }
        return image;
    }

    synchronized void remove(JSONObject photo, String credential) {
        try {
            File entry = new File(directory(credential), storageKey(HeartPhotos.photoRoute(photo)));
            revision++;
            new AtomicFile(entry).delete();
        } catch (IOException ignored) {
            // Invalid routes never enter the cache.
        }
    }

    synchronized void clearInactiveSession(String credential) {
        if (session.equals(credential)) return;
        File[] entries = directory(credential).listFiles();
        if (entries == null) return;
        for (File entry : entries) entry.delete();
        directory(credential).delete();
    }

    private void checkSession(String credential) throws IOException {
        if (credential.isEmpty() || !session.equals(credential)) throw new IOException("Photo session changed");
    }

    private File directory(String credential) {
        return new File(root, storageKey(credential));
    }

    private static void store(File entry, HeartPhotos.Image image) {
        File directory = entry.getParentFile();
        if (!directory.isDirectory() && !directory.mkdirs()) return;
        AtomicFile atomic = new AtomicFile(entry);
        FileOutputStream stream = null;
        try {
            stream = atomic.startWrite();
            stream.write(image.bytes);
            atomic.finishWrite(stream);
        } catch (IOException unavailable) {
            if (stream != null) atomic.failWrite(stream);
            return;
        }
        File[] entries = directory.listFiles(File::isFile);
        if (entries == null) return;
        long total = 0;
        for (File stored : entries) total += stored.length();
        if (total <= CAPACITY) return;
        Arrays.sort(entries, Comparator.comparingLong(File::lastModified));
        for (File stored : entries) {
            long size = stored.length();
            if (stored.delete()) total -= size;
            if (total <= CAPACITY) break;
        }
    }

    static String storageKey(String value) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            StringBuilder printable = new StringBuilder(hash.length * 2);
            for (byte item : hash) {
                printable.append(Character.forDigit((item & 0xff) >>> 4, 16));
                printable.append(Character.forDigit(item & 0xf, 16));
            }
            return printable.toString();
        } catch (NoSuchAlgorithmException unavailable) {
            throw new IllegalStateException("SHA-256 is unavailable", unavailable);
        }
    }
}

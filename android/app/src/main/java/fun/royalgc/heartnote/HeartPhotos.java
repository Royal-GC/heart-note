package fun.royalgc.heartnote;

import android.content.ContentResolver;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.ImageDecoder;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.net.Uri;
import android.os.Build;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

final class HeartPhotos {
    private static final int LIMIT = 3 * 1024 * 1024;

    static final class Image {
        final byte[] bytes;
        final String mime;

        Image(byte[] bytes, String mime) {
            this.bytes = bytes;
            this.mime = mime;
        }
    }

    static Image prepare(ContentResolver resolver, Uri uri) throws IOException {
        byte[] bytes;
        try (InputStream input = resolver.openInputStream(uri)) {
            if (input == null) throw new IOException("Cannot open image");
            bytes = read(input);
        }
        if (bytes != null) {
            String actual = sniff(bytes);
            String declared = resolver.getType(uri);
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
            if (actual != null && actual.equals(bounds.outMimeType) && bounds.outWidth > 0 && bounds.outHeight > 0
                    && (declared == null || !declared.startsWith("image/") || actual.equalsIgnoreCase(declared))) {
                return new Image(bytes, actual);
            }
        }

        return prepareJpeg(resolver, uri);
    }

    // A camera may append a motion clip or vendor metadata after the JPEG end marker.
    // A meal records the still image. Decode with orientation, then write a self-contained JPEG.
    static Image prepareJpeg(ContentResolver resolver, Uri uri) throws IOException {
        Bitmap bitmap = decodeForDisplay(resolver, uri, 2000);
        try {
            for (int quality = 88; quality >= 46; quality -= 14) {
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                if (bitmap.compress(Bitmap.CompressFormat.JPEG, quality, output) && output.size() <= LIMIT) {
                    return new Image(output.toByteArray(), "image/jpeg");
                }
            }
            throw new IOException("Photo too large after compression");
        } finally {
            bitmap.recycle();
        }
    }

    static Bitmap decodeForDisplay(ContentResolver resolver, Uri uri, int maximumSide) throws IOException {
        if (Build.VERSION.SDK_INT >= 28) {
            try {
                ImageDecoder.Source source = ImageDecoder.createSource(resolver, uri);
                return ImageDecoder.decodeBitmap(source, (decoder, info, ignored) -> {
                    decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                    int width = info.getSize().getWidth();
                    int height = info.getSize().getHeight();
                    float scale = Math.min(1, (float) maximumSide / Math.max(width, height));
                    if (scale < 1) decoder.setTargetSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
                });
            } catch (IOException | IllegalArgumentException unsupported) {
                // Some document providers and older bitmap formats still decode through BitmapFactory.
            }
        }
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        try (InputStream input = resolver.openInputStream(uri)) {
            if (input == null) throw new IOException("Cannot open image");
            BitmapFactory.decodeStream(input, null, bounds);
        }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw new IOException("Cannot read image dimensions");
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = sample(bounds, maximumSide);
        Bitmap bitmap;
        try (InputStream input = resolver.openInputStream(uri)) {
            bitmap = BitmapFactory.decodeStream(input, null, options);
        }
        bitmap = fitBitmap(bitmap, maximumSide);
        try (InputStream input = resolver.openInputStream(uri)) {
            if (input == null) return bitmap;
            Bitmap upright = orient(bitmap, new ExifInterface(input).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1));
            if (upright != bitmap) bitmap.recycle();
            return upright;
        } catch (IOException ignored) {
            return bitmap;
        }
    }

    static String photoRoute(JSONObject photo) throws IOException {
        String route = photo.optString("url");
        if (!route.matches("/heart-note/api/(?:(?:meals|vault)/)?photos/[0-9a-fA-F-]{36}")) throw new IOException("Invalid photo address");
        return route;
    }

    static Image fetch(String route, String credential) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(new URL(HeartApi.SITE), route).openConnection();
        try {
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(15000);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("Authorization", "Bearer " + credential);
            if (connection.getResponseCode() != 200 || !supported(connection.getContentType())) {
                throw new IOException("Photo unavailable");
            }
            try (InputStream input = connection.getInputStream()) {
                byte[] bytes = read(input);
                if (bytes == null || bytes.length == 0) throw new IOException("Invalid photo size");
                return new Image(bytes, connection.getContentType());
            }
        } finally {
            connection.disconnect();
        }
    }

    static Bitmap preview(Image image, int maximumSide) throws IOException {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(image.bytes, 0, image.bytes.length, bounds);
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = sample(bounds, maximumSide);
        Bitmap bitmap = BitmapFactory.decodeByteArray(image.bytes, 0, image.bytes.length, options);
        bitmap = fitBitmap(bitmap, maximumSide);
        try (InputStream input = new java.io.ByteArrayInputStream(image.bytes)) {
            Bitmap upright = orient(bitmap, new ExifInterface(input).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1));
            if (upright != bitmap) bitmap.recycle();
            return upright;
        } catch (IOException ignored) {
            return bitmap;
        }
    }

    static void save(ContentResolver resolver, Uri uri, Image image) throws IOException {
        try (OutputStream output = resolver.openOutputStream(uri)) {
            if (output == null) throw new IOException("Cannot save photo");
            output.write(image.bytes);
        }
    }

    static Image readFile(File file) throws IOException {
        try (InputStream input = new FileInputStream(file)) {
            byte[] bytes = read(input);
            String mime = bytes == null ? null : sniff(bytes);
            if (mime == null) throw new IOException("Cannot read stored image");
            return new Image(bytes, mime);
        }
    }

    static String fileName(Image image) {
        return "心上铃-" + System.currentTimeMillis() + "." + extension(image.mime);
    }

    static String extension(String mime) {
        String extension;
        switch (mime) {
            case "image/png": extension = "png"; break;
            case "image/webp": extension = "webp"; break;
            case "image/gif": extension = "gif"; break;
            default: extension = "jpg";
        }
        return extension;
    }

    private static boolean supported(String mime) {
        return "image/jpeg".equals(mime) || "image/png".equals(mime) || "image/webp".equals(mime) || "image/gif".equals(mime);
    }

    private static String sniff(byte[] data) {
        if (data.length >= 3 && (data[0] & 255) == 255 && (data[1] & 255) == 216 && (data[2] & 255) == 255) return "image/jpeg";
        if (data.length >= 8 && (data[0] & 255) == 137 && startsAt(data, 1, "PNG\r\n\u001A\n")) return "image/png";
        if (startsAt(data, 0, "GIF87a") || startsAt(data, 0, "GIF89a")) return "image/gif";
        if (startsAt(data, 0, "RIFF") && startsAt(data, 8, "WEBP")) return "image/webp";
        return null;
    }

    private static boolean startsAt(byte[] data, int offset, String magic) {
        if (data.length < offset + magic.length()) return false;
        for (int i = 0; i < magic.length(); i++) if (data[offset + i] != magic.charAt(i)) return false;
        return true;
    }

    private static byte[] read(InputStream input) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] block = new byte[8192];
        for (int count; (count = input.read(block)) != -1; ) {
            if (buffer.size() + count > LIMIT) return null;
            buffer.write(block, 0, count);
        }
        return buffer.toByteArray();
    }

    private static int sample(BitmapFactory.Options bounds, int size) {
        if (size <= 0) throw new IllegalArgumentException("Invalid target size");
        int longest = Math.max(bounds.outWidth, bounds.outHeight);
        int value = 1;
        while (longest / value >= size * 2L) value *= 2;
        return value;
    }

    // BitmapFactory samples by powers of two. Bound the remaining pixels before
    // rotating so the EXIF copy and JPEG encoder never need the full image.
    private static Bitmap fitBitmap(Bitmap bitmap, int maximumSide) throws IOException {
        if (bitmap == null) throw new IOException("Cannot decode image");
        int width = bitmap.getWidth(), height = bitmap.getHeight();
        int longest = Math.max(width, height);
        if (longest <= maximumSide) return bitmap;
        float factor = (float) maximumSide / longest;
        Bitmap scaled = Bitmap.createScaledBitmap(bitmap, Math.max(1, Math.round(width * factor)),
                Math.max(1, Math.round(height * factor)), true);
        if (scaled != bitmap) bitmap.recycle();
        return scaled;
    }

    private static Bitmap orient(Bitmap bitmap, int orientation) {
        Matrix transform = new Matrix();
        switch (orientation) {
            case 2: transform.setScale(-1, 1); break;
            case 3: transform.setRotate(180); break;
            case 4: transform.setScale(1, -1); break;
            case 5: transform.setRotate(90); transform.postScale(-1, 1); break;
            case 6: transform.setRotate(90); break;
            case 7: transform.setRotate(-90); transform.postScale(-1, 1); break;
            case 8: transform.setRotate(-90); break;
            default: return bitmap;
        }
        return Bitmap.createBitmap(bitmap, 0, 0, bitmap.getWidth(), bitmap.getHeight(), transform, true);
    }

    private HeartPhotos() {}
}

package fun.royalgc.heartnote;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.util.UUID;

public final class MealCameraProvider extends ContentProvider {
    private static final String AUTHORITY = "fun.royalgc.heartnote.meal-camera";

    static Uri newPhoto() {
        return new Uri.Builder().scheme("content").authority(AUTHORITY)
                .appendPath(UUID.randomUUID() + ".jpg").build();
    }

    static File output(Context context, Uri uri) {
        String name = uri.getLastPathSegment();
        if (!AUTHORITY.equals(uri.getAuthority()) || uri.getPathSegments().size() != 1 || name == null
                || !name.matches("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\\.jpg")) {
            throw new IllegalArgumentException("Invalid meal camera path");
        }
        File captures = new File(context.getCacheDir(), "meal-captures");
        if (!captures.isDirectory() && !captures.mkdirs() && !captures.isDirectory()) {
            throw new IllegalStateException("Cannot create camera folder");
        }
        return new File(captures, name);
    }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { return "image/jpeg"; }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(output(getContext(), uri), ParcelFileDescriptor.parseMode(mode));
    }

    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String order) {
        File file = output(getContext(), uri);
        String[] columns = projection == null ? new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE} : projection;
        MatrixCursor cursor = new MatrixCursor(columns, 1);
        Object[] values = new Object[columns.length];
        for (int index = 0; index < columns.length; index++) {
            if (OpenableColumns.DISPLAY_NAME.equals(columns[index])) values[index] = file.getName();
            if (OpenableColumns.SIZE.equals(columns[index])) values[index] = file.length();
        }
        cursor.addRow(values);
        return cursor;
    }

    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String selection, String[] args) { throw new UnsupportedOperationException(); }
}

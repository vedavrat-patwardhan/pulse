package app.pulse.reminders;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.net.Uri;
import java.io.FileNotFoundException;
import java.io.IOException;

/** Read-only access for Android's notification player to the five bundled audio files. */
public final class ReminderToneProvider extends ContentProvider {
    @Override public boolean onCreate() { return true; }

    private ReminderAlerts.Tone tone(Uri uri) {
        return uri.getPathSegments().size() == 1 ? ReminderAlerts.Tone.find(uri.getLastPathSegment()) : null;
    }

    @Override public String getType(Uri uri) { return tone(uri) == null ? null : "audio/wav"; }

    @Override public AssetFileDescriptor openAssetFile(Uri uri, String mode) throws FileNotFoundException {
        var tone = tone(uri);
        if (!"r".equals(mode) || tone == null || getContext() == null) throw new FileNotFoundException();
        try {
            return getContext().getAssets().openFd("reminder_sounds/" + tone.id + ".wav");
        } catch (IOException unavailable) {
            throw new FileNotFoundException();
        }
    }

    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String order) { return null; }
    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String selection, String[] args) { throw new UnsupportedOperationException(); }
}

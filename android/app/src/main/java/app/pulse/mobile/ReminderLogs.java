package app.pulse.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import java.time.Instant;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class ReminderLogs {
    private static final String ENTRY = "entry:";
    private final SharedPreferences prefs;

    ReminderLogs(Context context) {
        prefs = context.getSharedPreferences("reminder_logs", Context.MODE_PRIVATE);
    }

    boolean save(String owner, String id, String kind, long startedAt, long endedAt) {
        if (prefs.contains(ENTRY + id)) return true;
        try {
            String entry = new JSONObject().put("owner", owner).put("id", id).put("kind", kind)
                    .put("startedAt", Instant.ofEpochMilli(startedAt).toString())
                    .put("endedAt", Instant.ofEpochMilli(endedAt).toString()).toString();
            return prefs.edit().putString(ENTRY + id, entry).commit();
        } catch (JSONException invalid) {
            return false;
        }
    }

    JSONArray pending(String owner) {
        var result = new JSONArray();
        for (var entry : prefs.getAll().entrySet()) {
            if (!entry.getKey().startsWith(ENTRY) || !(entry.getValue() instanceof String raw)) continue;
            try {
                var row = new JSONObject(raw);
                if (owner.equals(row.getString("owner"))) result.put(row);
            } catch (JSONException ignored) {
                // A damaged record should not hide the remaining queue.
            }
            if (result.length() == 20) break;
        }
        return result;
    }

    void acknowledge(String owner, JSONArray ids) {
        var edit = prefs.edit();
        for (int i = 0; i < ids.length(); i++) {
            String key = ENTRY + ids.optString(i);
            String raw = prefs.getString(key, null);
            if (raw == null) continue;
            try {
                if (owner.equals(new JSONObject(raw).getString("owner"))) edit.remove(key);
            } catch (JSONException ignored) {
                // Keep unmatched entries associated with their original account.
            }
        }
        edit.apply();
    }

    void clear() {
        prefs.edit().clear().apply();
    }
}

package app.pulse.wear;

import android.content.SharedPreferences;
import android.os.SystemClock;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Main-thread state shared by the player and the foreground recorder. */
final class Session {
    static Session active;
    final LiveLink link = new LiveLink();
    final SharedPreferences store;
    final Workouts.Workout workout;
    final WorkoutClock clock;
    final JSONObject data;
    final JSONArray heart;
    final JSONArray segments;
    final String owner;
    long origin;
    int reps;
    double kg = -1;
    String status = "Timer only";
    int bpm;
    long lastReading;
    boolean closing;
    WorkoutService service;

    private Session(SharedPreferences prefs, Workouts.Workout workout, WorkoutClock clock, JSONObject data, String owner)
            throws JSONException {
        this.store = prefs;
        this.workout = workout;
        this.clock = clock;
        this.data = data;
        this.owner = owner;
        heart = data.getJSONArray("heart");
        segments = data.getJSONArray("segments");
        origin = SystemClock.elapsedRealtime() - Math.max(0, System.currentTimeMillis() - data.getLong("start"));
    }

    static Session begin(SharedPreferences prefs, Workouts.Workout workout, String mode, String owner, String claim) {
        try {
            var data = new JSONObject().put("id", claim == null ? UUID.randomUUID().toString() : claim).put("kind", workout.kind())
                .put("title", workout.title()).put("mode", mode).put("start", System.currentTimeMillis())
                .put("segments", new JSONArray()).put("heart", new JSONArray());
            if (claim != null) data.put("transfer",workout.id().substring(5));
            if (!workout.activityId().isEmpty()) data.put("activityId", workout.activityId()).put("activityVersion", workout.activityVersion());
            if (workout.id().length() == 36) data.put("templateId", workout.id());
            var s = new Session(prefs, workout, new WorkoutClock(workout.steps()), data, owner);
            s.clock.resume(s.origin);
            s.reps = s.clock.current().reps();
            s.kg = s.clock.current().kg();
            active = s;
            s.persist();
            return s;
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    static Session restore(SharedPreferences prefs) {
        if (active != null) return active;
        String raw = prefs.getString("active-workout", null);
        if (raw == null) return null;
        try {
            var workout = WorkoutJson.workout(new JSONObject(raw));
            long start = prefs.getLong("active-start", -1);
            if (start > SystemClock.elapsedRealtime()) start = -1;
            var clock = new WorkoutClock(workout.steps(), prefs.getInt("active-step", 0),
                prefs.getLong("active-worked", 0), prefs.getLong("active-segment", 0), start);
            clock.waitForTap = prefs.getBoolean("wait", false);
            clock.extraSec = prefs.getInt("extra", 0);
            if (!prefs.contains("workout-data")) {
                // A player from before sensor tracking can resume locally without inventing rep results.
                var old = new Session(prefs, workout, clock, new JSONObject()
                    .put("id", UUID.randomUUID().toString()).put("title", workout.title()).put("mode", "plan")
                    .put("start", System.currentTimeMillis() - clock.workedMs() - clock.elapsed(SystemClock.elapsedRealtime()))
                    .put("segments", new JSONArray()).put("heart", new JSONArray()), "");
                for (int i = 0; i < clock.index(); i++) {
                    var part = workout.steps().get(i);
                    old.segments.put(new JSONObject().put("name", part.name()).put("rest", part.rest()));
                }
                if (clock.finished()) old.data.put("end", System.currentTimeMillis());
                else old.reps = clock.current().reps();
                return active = old;
            }
            var s = new Session(prefs, workout, clock, new JSONObject(prefs.getString("workout-data", "")),
                prefs.getString("active-owner", ""));
            s.reps = prefs.getInt("reps", 0);
            s.kg = prefs.getFloat("kg", -1);
            return active = s;
        } catch (JSONException e) { return null; }
    }

    void persist() {
        if (active != this) return;
        link.publish(this,false);
        store.edit().putString("active-workout", WorkoutJson.snapshot(workout))
            .putString("workout-data", data.toString()).putString("active-owner", owner)
            .putInt("active-step", clock.index()).putLong("active-worked", clock.workedMs())
            .putLong("active-segment", clock.segmentMs()).putLong("active-start", clock.startedMs())
            .putBoolean("wait", clock.waitForTap).putInt("extra", clock.extraSec)
            .putInt("reps", reps).putFloat("kg", (float) kg).apply();
    }

    void clear(SharedPreferences.Editor editor) {
        active = null;
        editor.remove("active-workout").remove("workout-data").remove("active-owner").remove("active-id")
            .remove("reps").remove("kg").apply();
    }

    void enableTracking() {
        try { data.put("trackingEnabled", true); }
        catch (JSONException e) { throw new IllegalStateException(e); }
        persist();
    }

    void advance(boolean skip, boolean finish) {
        if (clock.finished()) return;
        long now = SystemClock.elapsedRealtime();
        var step = clock.current();
        long before = clock.workedMs() / 1000;
        clock.next(now);
        try {
            var result = new JSONObject().put("name", step.name()).put("rest", step.rest())
                .put("skipped", skip).put("seconds", clock.workedMs() / 1000 - before);
            if (!step.exerciseId().isEmpty()) result.put("exerciseId", step.exerciseId());
            if (!skip && reps > 0) result.put("reps", reps);
            if (!skip && kg >= 0 && !step.rest()) result.put("kg", kg);
            segments.put(result);
            if (finish) {
                while (!clock.finished()) {
                    var left = clock.current();
                    segments.put(new JSONObject().put("name", left.name()).put("rest", left.rest())
                        .put("seconds", 0).put("skipped", true));
                    clock.next(now);
                }
            }
            if (clock.finished()) {
                data.put("end", data.getLong("start") + now - origin);
                if (service != null) service.finish();
            } else {
                var next = clock.current();
                reps = next.reps();
                kg = next.kg();
                if (!next.rest() && kg < 0) {
                    for (int i = segments.length() - 1; i >= 0; i--) {
                        var prior = segments.getJSONObject(i);
                        if (prior.optString("name").equals(next.name()) && prior.has("kg")) {
                            kg = prior.optDouble("kg");
                            break;
                        }
                    }
                }
                clock.waitForTap = next.rest() && data.optString("mode").equals("manual");
            }
            persist();
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    boolean hasWork() {
        for (int i = 0; i < segments.length(); i++) {
            var step = segments.optJSONObject(i);
            if (!step.optBoolean("skipped") && !step.optBoolean("rest")) return true;
        }
        return false;
    }

    void sample(long elapsed, int value) {
        long second = (elapsed - origin) / 1000;
        if (value < 20 || value > 250 || elapsed < origin || elapsed < lastReading ||
            second > 86400 || (data.has("end") && elapsed - origin > data.optLong("end") - data.optLong("start"))) return;
        bpm = value;
        lastReading = elapsed;
        if (heart.length() > 0 && second <= heart.optJSONArray(heart.length() - 1).optLong(0)) return;
        if (heart.length() < 21600) heart.put(new JSONArray().put(second).put(value));
    }

    void metric(String key, Number n) {
        if (n == null || !Double.isFinite(n.doubleValue()) || n.doubleValue() < 0) return;
        try { data.put(key, Math.round(n.doubleValue() * 10) / 10.0); }
        catch (JSONException ignored) { }
    }
}

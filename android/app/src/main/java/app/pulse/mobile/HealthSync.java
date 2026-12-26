package app.pulse.mobile;

import android.annotation.TargetApi;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.health.connect.*;
import android.health.connect.datatypes.*;
import android.health.connect.datatypes.Record;
import android.os.OutcomeReceiver;
import org.json.*;
import java.time.*;
import java.util.*;
import java.util.function.Consumer;

@TargetApi(34)
final class HealthSync {
    private static final String PREFIX = "android.permission.health.";
    private static final String[] TYPES = {"READ_STEPS","READ_WEIGHT","READ_RESTING_HEART_RATE","WRITE_EXERCISE","WRITE_HEART_RATE"};
    private final Activity activity;
    private final JSONObject input;
    private final Consumer<Object> send;
    private final HealthConnectManager manager;
    private final SharedPreferences prefs;
    private final String owner;
    private final JSONObject output = new JSONObject();
    private final ArrayDeque<Runnable> tasks = new ArrayDeque<>();
    private int failures;

    HealthSync(Activity a, JSONObject input, Consumer<Object> send) throws JSONException {
        activity = a;
        this.input = input;
        this.send = send;
        manager = a.getSystemService(HealthConnectManager.class);
        prefs = a.getSharedPreferences("health-sync", Activity.MODE_PRIVATE);
        owner = UUID.fromString(input.getString("owner")).toString();
    }

    boolean requested() { return manager != null && input.optString("action").equals("connect"); }
    private boolean granted(String type) { return activity.checkSelfPermission(PREFIX + type) == PackageManager.PERMISSION_GRANTED; }
    private boolean linked() { return owner.equals(prefs.getString("owner", "")); }
    void request(Runnable cancel) {
        Runnable decline = () -> { cancel.run(); status(); };
        new AlertDialog.Builder(activity).setTitle("Connect this Pulse account?")
            .setMessage(HealthPrivacy.POLICY + "\n\nOnly one Pulse account on this phone can sync at a time.")
            .setNegativeButton("Cancel", (d,i) -> decline.run()).setOnCancelListener(d -> decline.run())
            .setPositiveButton("Continue", (d,i) -> {
                try {
                    String[] permissions = Arrays.stream(TYPES).filter(t -> !granted(t)).map(t -> PREFIX+t).toArray(String[]::new);
                    if (permissions.length == 0) { cancel.run(); connected(); }
                    else activity.requestPermissions(permissions, 18);
                } catch (RuntimeException e) { failures++; decline.run(); }
            }).show();
    }
    void connected() {
        if (Arrays.stream(TYPES).anyMatch(this::granted)) prefs.edit().putString("owner",owner).apply();
        status();
    }
    private void put(String key,Object value) {
        try { output.put(key,value); } catch (JSONException e) { failures++; }
    }
    private void status() {
        put("available",manager != null);
        put("connected",linked());
        JSONArray allowed = new JSONArray();
        for (String type : TYPES) if (granted(type)) allowed.put(type);
        put("allowed",allowed);
        put("failures",failures);
        send.accept(output);
    }
    void run() {
        if (manager == null) { status(); return; }
        try {
            switch (input.optString("action")) {
                case "disconnect" -> { if (linked()) prefs.edit().remove("owner").apply(); }
                case "settings" -> activity.startActivity(new Intent(HealthConnectManager.ACTION_MANAGE_HEALTH_PERMISSIONS)
                    .putExtra(Intent.EXTRA_PACKAGE_NAME, activity.getPackageName()));
                case "read" -> {
                    if (!linked()) break;
                    ZoneId zone = ZoneId.of(input.getString("tz"));
                    Instant now = Instant.now();
                    if (granted("READ_STEPS")) {
                        JSONObject totals = new JSONObject();
                        put("steps",totals);
                        for (int i=0;i<7;i++) {
                            LocalDate date = now.atZone(zone).toLocalDate().minusDays(i);
                            Instant start = date.atStartOfDay(zone).toInstant();
                            Instant end = i==0 ? now : date.plusDays(1).atStartOfDay(zone).toInstant();
                            tasks.add(() -> steps(date, start, end, totals));
                        }
                    }
                    if (granted("READ_WEIGHT")) tasks.add(() -> latest(WeightRecord.class,now));
                    if (granted("READ_RESTING_HEART_RATE")) tasks.add(() -> latest(RestingHeartRateRecord.class,now));
                }
                case "write" -> {
                    if (linked() && granted("WRITE_EXERCISE")) tasks.add(this::write);
                }
                default -> { }
            }
        } catch (Exception e) { failures++; }
        next();
    }
    private void next() {
        if (!linked() || tasks.isEmpty()) { status(); return; }
        try { tasks.remove().run(); }
        catch (RuntimeException e) { failures++; next(); }
    }
    private <T> OutcomeReceiver<T,HealthConnectException> callback(Consumer<T> f) {
        return new OutcomeReceiver<>() {
            @Override public void onResult(T result) {
                try { if (linked()) f.accept(result); } catch (RuntimeException e) { failures++; }
                next();
            }
            @Override public void onError(HealthConnectException error) { failures++; next(); }
        };
    }
    private TimeRangeFilter range(Instant start,Instant end) {
        return new TimeInstantRangeFilter.Builder().setStartTime(start).setEndTime(end).build();
    }
    private void steps(LocalDate date, Instant start, Instant end, JSONObject totals) {
        var request = new AggregateRecordsRequest.Builder<Long>(range(start,end))
            .addAggregationType(StepsRecord.STEPS_COUNT_TOTAL).build();
        manager.aggregate(request,activity.getMainExecutor(),callback(response -> {
            Long count = response.get(StepsRecord.STEPS_COUNT_TOTAL);
            try { if (count != null && count >= 0 && count <= 200000) totals.put(date.toString(),count); }
            catch (JSONException e) { failures++; }
        }));
    }
    private <T extends Record> void latest(Class<T> type, Instant now) {
        var request = new ReadRecordsRequestUsingFilters.Builder<>(type)
            .setTimeRangeFilter(range(now.minus(Duration.ofDays(7)),now)).setAscending(false).setPageSize(1).build();
        manager.readRecords(request,activity.getMainExecutor(),callback(response -> {
            if (response.getRecords().isEmpty()) return;
            Record r = response.getRecords().get(0);
            if (r instanceof WeightRecord w) {
                double kg = w.getWeight().getInGrams() / 1000;
                if (kg >= 20 && kg <= 400) put("weight",new JSONArray().put(w.getTime().toEpochMilli()).put(Double.valueOf(kg)));
                else failures++;
            }
            if (r instanceof RestingHeartRateRecord h) {
                long bpm = h.getBeatsPerMinute();
                if (bpm >= 25 && bpm <= 220) put("resting_hr",new JSONArray().put(h.getTime().toEpochMilli()).put(bpm));
                else failures++;
            }
        }));
    }
    private Metadata meta(String key,long version) {
        return new Metadata.Builder().setClientRecordId("pulse-"+key).setClientRecordVersion(version)
            .setRecordingMethod(Metadata.RECORDING_METHOD_ACTIVELY_RECORDED).build();
    }
    private void write() {
        try {
            var id = UUID.fromString(input.getString("id")).toString();
            long version = input.getLong("version");
            Instant start = Instant.ofEpochMilli(input.getLong("start")), end = Instant.ofEpochMilli(input.getLong("end"));
            int type = switch (input.getString("kind")) {
                case "gym" -> ExerciseSessionType.EXERCISE_SESSION_TYPE_STRENGTH_TRAINING;
                case "run" -> ExerciseSessionType.EXERCISE_SESSION_TYPE_RUNNING;
                case "yoga" -> ExerciseSessionType.EXERCISE_SESSION_TYPE_YOGA;
                default -> ExerciseSessionType.EXERCISE_SESSION_TYPE_OTHER_WORKOUT;
            };
            List<Record> records = new ArrayList<>();
            records.add(new ExerciseSessionRecord.Builder(meta(id,version),start,end,type).setTitle(input.getString("title")).build());
            var heart = input.optJSONArray("heart");
            if (heart != null && granted("WRITE_HEART_RATE")) {
                var samples = new ArrayList<HeartRateRecord.HeartRateSample>();
                for (int i=0;i<heart.length();i++) {
                    JSONArray pair = heart.getJSONArray(i);
                    Instant at = Instant.ofEpochMilli(pair.getLong(0));
                    if (!at.isBefore(start) && at.isBefore(end)) samples.add(new HeartRateRecord.HeartRateSample(pair.getLong(1),at));
                }
                if (!samples.isEmpty()) records.add(new HeartRateRecord.Builder(meta("hr-"+id,version),start,end,samples).build());
            }
            manager.insertRecords(records,activity.getMainExecutor(),callback(r -> put("written",true)));
        } catch (Exception e) { failures++; next(); }
    }
}

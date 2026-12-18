package app.pulse.wear;

import android.Manifest;
import android.app.*;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.*;
import androidx.health.services.client.*;
import androidx.health.services.client.data.*;
import com.google.common.util.concurrent.ListenableFuture;
import java.util.HashSet;
import java.util.function.Consumer;
import static androidx.health.services.client.data.DataType.*;

public final class WorkoutService extends Service implements ExerciseUpdateCallback {
    static final String HEART = Build.VERSION.SDK_INT >= 36
        ? "android.permission.health.READ_HEART_RATE" : Manifest.permission.BODY_SENSORS;
    static final String MOTION = Manifest.permission.ACTIVITY_RECOGNITION;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private ExerciseClient client;
    private Session session;
    private boolean owned, starting, stopping, stopped;
    private long lastSave;

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (session != null) return START_NOT_STICKY;
        session = Session.active;
        if (session == null || session.clock.finished()) {
            stopSelf();
            return START_NOT_STICKY;
        }
        session.service = this;
        try {
            getSystemService(NotificationManager.class).createNotificationChannel(
                new NotificationChannel("training", "Workout in progress", NotificationManager.IMPORTANCE_LOW));
            var open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
            startForeground(311, new Notification.Builder(this, "training").setSmallIcon(R.drawable.ic_pulse)
                .setContentTitle("Pulse workout").setContentText("Return to your workout").setOngoing(true)
                .setContentIntent(open).build());
            handler.post(ticker);
            client = HealthServices.getClient(this).getExerciseClient();
            session.status = "Finding sensors…";
            listen(client.getCurrentExerciseInfoAsync(), info -> {
                if (stopping) return;
                int state = info.getExerciseTrackedStatus();
                if (state == ExerciseTrackedStatus.OTHER_APP_IN_PROGRESS) {
                    session.status = "Another app is tracking";
                    return;
                }
                owned = state == ExerciseTrackedStatus.OWNED_EXERCISE_IN_PROGRESS;
                client.setUpdateCallback(getMainExecutor(), this);
                if (!owned) listen(client.getCapabilitiesAsync(), this::start);
                else syncPause();
            });
        } catch (RuntimeException error) {
            unavailable();
            if (error instanceof SecurityException) close();
        }
        return START_NOT_STICKY;
    }

    private final Runnable ticker = new Runnable() {
        @Override public void run() {
            if (stopping || session != Session.active) { finish(); return; }
            if (session.clock.due(SystemClock.elapsedRealtime())) {
                session.advance(false, false);
                getSystemService(Vibrator.class).vibrate(VibrationEffect.createOneShot(220, VibrationEffect.DEFAULT_AMPLITUDE));
            }
            if (!stopping) handler.postDelayed(this, 300);
        }
    };

    private <T> void listen(ListenableFuture<T> future, Consumer<T> done) {
        future.addListener(() -> {
            if (stopped) return;
            try { done.accept(future.get()); }
            catch (Exception e) { unavailable(); }
        }, getMainExecutor());
    }

    private void unavailable() {
        if (session != null) session.status = "Sensors unavailable";
    }

    private void start(ExerciseCapabilities caps) {
        if (stopping) return;
        var preferred = switch (session.workout.kind()) {
            case "gym" -> ExerciseType.STRENGTH_TRAINING;
            case "run" -> ExerciseType.RUNNING;
            case "yoga" -> ExerciseType.YOGA;
            case "breathwork" -> ExerciseType.GUIDED_BREATHING;
            default -> session.workout.id().equals("walk") ? ExerciseType.WALKING : ExerciseType.WORKOUT;
        };
        var type = caps.getSupportedExerciseTypes().contains(preferred) ? preferred : ExerciseType.WORKOUT;
        var supported = caps.getExerciseTypeCapabilities(type).getSupportedDataTypes();
        var types = new HashSet<DataType<?, ?>>();
        if (checkSelfPermission(HEART) == PackageManager.PERMISSION_GRANTED) types.add(HEART_RATE_BPM);
        if (checkSelfPermission(MOTION) == PackageManager.PERMISSION_GRANTED) {
            java.util.Collections.addAll(types, STEPS_TOTAL, CALORIES_TOTAL, DISTANCE_TOTAL, ELEVATION_GAIN_TOTAL,
                FLOORS_TOTAL, REP_COUNT_TOTAL, STEPS_PER_MINUTE_STATS, SPEED_STATS);
        }
        types.retainAll(supported);
        if (types.isEmpty()) { unavailable(); return; }
        session.status = types.contains(HEART_RATE_BPM) ? "Waiting for pulse" : "Motion only";
        var config = new ExerciseConfig.Builder(type).setDataTypes(types).setIsGpsEnabled(false).build();
        starting = true;
        listen(client.startExerciseAsync(config), ignored -> {
            starting = false;
            owned = true;
            if (stopping) end(); else if (!session.clock.running()) syncPause();
        });
    }

    void syncPause() {
        if (owned && !stopping) {
            try { listen(session.clock.running() ? client.resumeExerciseAsync() : client.pauseExerciseAsync(), ignored -> {}); }
            catch (RuntimeException e) { unavailable(); }
        }
    }

    @Override public void onExerciseUpdateReceived(ExerciseUpdate update) {
        if (stopped || session != Session.active) return;
        var m = update.getLatestMetrics();
        for (var sample : m.getData(HEART_RATE_BPM)) {
            if (sample.getAccuracy() instanceof HeartRateAccuracy accuracy &&
                (accuracy.getSensorStatus() == HeartRateAccuracy.SensorStatus.NO_CONTACT ||
                 accuracy.getSensorStatus() == HeartRateAccuracy.SensorStatus.UNRELIABLE)) continue;
            session.sample(sample.getTimeDurationFromBoot().toMillis(), (int) Math.round(sample.getValue()));
        }
        if (m.getData(STEPS_TOTAL) != null) session.metric("steps", m.getData(STEPS_TOTAL).getTotal());
        if (m.getData(CALORIES_TOTAL) != null) session.metric("kcal", m.getData(CALORIES_TOTAL).getTotal());
        if (m.getData(DISTANCE_TOTAL) != null) session.metric("meters", m.getData(DISTANCE_TOTAL).getTotal());
        if (m.getData(ELEVATION_GAIN_TOTAL) != null) session.metric("ascent", m.getData(ELEVATION_GAIN_TOTAL).getTotal());
        if (m.getData(FLOORS_TOTAL) != null) session.metric("floors", m.getData(FLOORS_TOTAL).getTotal());
        if (m.getData(REP_COUNT_TOTAL) != null) session.metric("detectedReps", m.getData(REP_COUNT_TOTAL).getTotal());
        if (m.getData(STEPS_PER_MINUTE_STATS) != null) session.metric("cadence", m.getData(STEPS_PER_MINUTE_STATS).getAverage());
        if (m.getData(SPEED_STATS) != null) session.metric("speed", m.getData(SPEED_STATS).getAverage());
        if (SystemClock.elapsedRealtime() - lastSave > 15000) {
            lastSave = SystemClock.elapsedRealtime();
            session.persist();
        }
        if (update.getExerciseStateInfo().getState().isEnded()) {
            owned = false;
            if (stopping) close();
            else session.status = "Sensor session ended";
        }
    }

    void finish() {
        if (stopping) return;
        stopping = session.closing = true;
        handler.removeCallbacks(ticker);
        handler.postDelayed(this::close, 5000);
        if (owned) end();
        else if (!starting) close();
    }

    private void end() {
        try {
            listen(client.endExerciseAsync(), ignored -> handler.postDelayed(this::close, 800));
        } catch (RuntimeException e) { close(); }
    }

    private void close() {
        if (stopped) return;
        stopped = true;
        handler.removeCallbacksAndMessages(null);
        if (session != null) {
            session.closing = false;
            session.service = null;
            if (session == Session.active) session.persist();
        }
        try {
            if (client != null) client.clearUpdateCallbackAsync(this);
        } catch (RuntimeException ignored) { /* Health Services may have disconnected. */ }
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override public void onDestroy() {
        if (!stopped && owned) end();
        close();
        super.onDestroy();
    }
    @Override public void onRegistered() {}
    @Override public void onRegistrationFailed(Throwable t) { unavailable(); }
    @Override public void onLapSummaryReceived(ExerciseLapSummary lap) {}
    @Override public void onAvailabilityChanged(DataType<?, ?> type, Availability availability) {}
}

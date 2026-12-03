package app.pulse.wear;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import java.io.IOException;
import java.time.DateTimeException;
import java.util.Objects;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.function.Consumer;
import org.json.JSONException;
import org.json.JSONObject;

public final class ReminderSyncJob extends JobService {
    enum Result { UPDATED, OFFLINE, REPAIR }

    private static final int JOB = 1;
    private static final long MINUTE = 60_000;
    private static final java.util.concurrent.ExecutorService NETWORK = Executors.newSingleThreadExecutor();
    private Future<?> sync;
    private JobParameters running;

    static void update(Context context) {
        var scheduler = context.getSystemService(JobScheduler.class);
        if (!new WatchReminders(context).syncEnabled()) {
            scheduler.cancel(JOB);
        } else if (scheduler.getPendingJob(JOB) == null) {
            scheduler.schedule(new JobInfo.Builder(JOB, new ComponentName(context, ReminderSyncJob.class))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPeriodic(30 * MINUTE, 10 * MINUTE)
                    .setPersisted(true)
                    .build());
        }
    }

    /** Called from the main thread. Publication and device changes also run there. */
    static Future<?> refresh(Context context, Consumer<Result> completed) {
        Context app = context.getApplicationContext();
        var reminders = new WatchReminders(app);
        var key = new DeviceKey(app.getSharedPreferences(DeviceKey.PREFERENCES, MODE_PRIVATE));
        String token = key.get();
        var main = new Handler(Looper.getMainLooper());
        return NETWORK.submit(() -> {
            if (token == null) {
                main.post(() -> {
                    if (reminders.enabled() && key.get() == null) reminders.requirePairing();
                    completed.accept(Result.REPAIR);
                });
                return;
            }
            try {
                JSONObject settings = new WearApi().reminders(token);
                main.post(() -> {
                    if (!reminders.enabled() || !Objects.equals(token, key.get())) {
                        completed.accept(Result.REPAIR);
                        return;
                    }
                    try {
                        reminders.save(settings);
                        completed.accept(Result.UPDATED);
                    } catch (JSONException | DateTimeException | IllegalArgumentException invalid) {
                        completed.accept(Result.OFFLINE);
                    }
                });
            } catch (WearApi.ApiException error) {
                main.post(() -> {
                    boolean repair = error.status == 401 || error.status == 403;
                    if (repair && reminders.enabled() && Objects.equals(token, key.get())) reminders.requirePairing();
                    completed.accept(repair ? Result.REPAIR : Result.OFFLINE);
                });
            } catch (IOException | JSONException error) {
                main.post(() -> completed.accept(Result.OFFLINE));
            }
        });
    }

    @Override public boolean onStartJob(JobParameters params) {
        if (!new WatchReminders(this).syncEnabled()) return false;
        running = params;
        sync = refresh(this, result -> {
            if (running != params) return;
            running = null;
            sync = null;
            jobFinished(params, false);
        });
        return true;
    }

    @Override public boolean onStopJob(JobParameters params) {
        if (running == params) {
            running = null;
            if (sync != null) sync.cancel(true);
            sync = null;
        }
        return new WatchReminders(this).syncEnabled();
    }
}

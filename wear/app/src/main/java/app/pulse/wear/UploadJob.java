package app.pulse.wear;

import android.app.job.*;
import android.content.*;
import java.util.concurrent.*;
import org.json.JSONObject;

/** A durable entry per recording. Pairing again only drains the same account's entries. */
public final class UploadJob extends JobService {
    private static final int JOB = 27;
    private static final ExecutorService NETWORK = Executors.newSingleThreadExecutor();
    private Future<?> running;

    static String prefix(String owner) { return "upload/" + owner + "/"; }

    static int pending(SharedPreferences prefs) {
        String key = prefix(prefs.getString("owner", ""));
        int count = 0;
        for (String name : prefs.getAll().keySet()) if (name.startsWith(key)) count++;
        return count;
    }

    static void schedule(Context context) {
        var prefs = context.getSharedPreferences(DeviceKey.PREFERENCES, MODE_PRIVATE);
        if (!prefs.getBoolean("can-upload", false) || pending(prefs) == 0) return;
        context.getSystemService(JobScheduler.class).schedule(
            new JobInfo.Builder(JOB, new ComponentName(context, UploadJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true)
                .setBackoffCriteria(30000, JobInfo.BACKOFF_POLICY_EXPONENTIAL).build());
    }

    // Share the queue and executor so a foreground send cannot race a scheduled retry.
    static void sendNow(SharedPreferences prefs) {
        NETWORK.execute(() -> drain(prefs));
    }

    @Override public boolean onStartJob(JobParameters params) {
        var prefs = getSharedPreferences(DeviceKey.PREFERENCES, MODE_PRIVATE);
        running = NETWORK.submit(() -> jobFinished(params, drain(prefs)));
        return true;
    }

    private static boolean drain(SharedPreferences prefs) {
        String owner = prefs.getString("owner", "");
        String token = new DeviceKey(prefs).get();
        boolean retry = false;
        if (token != null && !owner.isEmpty()) {
            var api = new WearApi();
            for (var entry : prefs.getAll().entrySet()) {
                if (!entry.getKey().startsWith(prefix(owner))) continue;
                if (Thread.currentThread().isInterrupted() || !owner.equals(prefs.getString("owner", ""))) break;
                try {
                    var data = new JSONObject((String) entry.getValue()).put("owner", owner);
                    if (api.upload(token, data).getString("id").equals(data.getString("id"))) {
                        prefs.edit().remove(entry.getKey()).apply();
                    }
                } catch (WearApi.ApiException e) {
                    if (e.status == 401 || e.status == 403) {
                        if (token.equals(new DeviceKey(prefs).get())) prefs.edit().putBoolean("can-upload", false).apply();
                        break;
                    }
                    if (e.status == 400) continue; // Keep locally for manual retry.
                    retry = true;
                    break;
                } catch (Exception e) { retry = true; break; }
            }
        }
        return retry;
    }

    @Override public boolean onStopJob(JobParameters params) {
        if (running != null) running.cancel(true);
        return true;
    }
}

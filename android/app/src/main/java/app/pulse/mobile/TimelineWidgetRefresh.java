package app.pulse.mobile;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.webkit.CookieManager;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Objects;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONException;
import org.json.JSONObject;

public final class TimelineWidgetRefresh extends JobService {
    private static final int PERIODIC = 6020;
    private static final int REFRESH_NOW = 6021;
    private static final String ENDPOINT = MainActivity.ORIGIN + "/api/android/timeline";
    private static final int MAX_BYTES = 160 * 1024;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final java.util.concurrent.ExecutorService executor = Executors.newSingleThreadExecutor();
    private final HashMap<Integer, ActiveJob> running = new HashMap<>();

    private record ActiveJob(JobParameters parameters, Future<?> task) {}

    static void schedule(Context context) {
        var scheduler = context.getSystemService(JobScheduler.class);
        if (scheduler.getPendingJob(PERIODIC) != null) return;
        scheduler.schedule(new JobInfo.Builder(PERIODIC, new ComponentName(context, TimelineWidgetRefresh.class))
                .setPeriodic(30 * 60_000L).setPersisted(true).build());
    }

    static void enqueue(Context context) {
        if (TimelineWidget.ids(context, AppWidgetManager.getInstance(context)).length == 0) return;
        var scheduler = context.getSystemService(JobScheduler.class);
        if (scheduler.getPendingJob(REFRESH_NOW) != null) return;
        scheduler.schedule(new JobInfo.Builder(REFRESH_NOW, new ComponentName(context, TimelineWidgetRefresh.class))
                .setMinimumLatency(500).setOverrideDeadline(5_000).build());
    }

    static void cancel(Context context) {
        var scheduler = context.getSystemService(JobScheduler.class);
        scheduler.cancel(REFRESH_NOW);
        scheduler.cancel(PERIODIC);
    }

    @Override public boolean onStartJob(JobParameters job) {
        if (TimelineWidget.ids(this, AppWidgetManager.getInstance(this)).length == 0) return false;
        int id = job.getJobId();
        var task = executor.submit(() -> {
            try {
                refresh();
            } finally {
                main.post(() -> {
                    var active = running.get(id);
                    if (active != null && active.parameters() == job) {
                        running.remove(id);
                        jobFinished(job, false);
                    }
                });
            }
        });
        running.put(id, new ActiveJob(job, task));
        return true;
    }

    @Override public boolean onStopJob(JobParameters job) {
        var active = running.remove(job.getJobId());
        if (active != null) active.task().cancel(true);
        return false;
    }

    @Override public void onDestroy() {
        executor.shutdownNow();
        super.onDestroy();
    }

    private void refresh() {
        int generation = TimelineWidget.generation();
        var cookies = CookieManager.getInstance();
        var sent = cookies.getCookie(ENDPOINT);
        if (sent == null || sent.isEmpty()) {
            TimelineWidget.accept(this, generation, null, true);
            return;
        }
        HttpsURLConnection connection = null;
        try {
            connection = (HttpsURLConnection) new URL(ENDPOINT).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(7_000);
            connection.setReadTimeout(7_000);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Cookie", sent);
            int status = connection.getResponseCode();
            if (status != 200 && status != 401 && status != 403) return;
            String snapshot = status == 200 ? readSnapshot(connection) : null;
            // If the WebView switched or refreshed sessions during this request, discard this response.
            synchronized (TimelineWidget.class) {
                if (Thread.currentThread().isInterrupted() || generation != TimelineWidget.generation()
                        || !Objects.equals(sent, cookies.getCookie(ENDPOINT))) return;
                for (var header : connection.getHeaderFields().entrySet()) {
                    if ("Set-Cookie".equalsIgnoreCase(header.getKey())) {
                        for (var value : header.getValue()) cookies.setCookie(ENDPOINT, value);
                        cookies.flush();
                    }
                }
                TimelineWidget.accept(this, generation, snapshot, status == 401);
            }
        } catch (IOException | JSONException unavailable) {
            // Keep the current day's cached timeline when offline or the server is unavailable.
        } finally {
            if (connection != null) connection.disconnect();
            if (TimelineWidget.snapshot(this) == null) TimelineWidget.redraw(this);
        }
    }

    private static String readSnapshot(HttpsURLConnection connection) throws IOException, JSONException {
        try (var input = connection.getInputStream(); var output = new ByteArrayOutputStream()) {
            var buffer = new byte[4096];
            int read;
            while ((read = input.read(buffer)) != -1) {
                if (output.size() + read > MAX_BYTES) throw new IOException("Timeline response too large");
                output.write(buffer, 0, read);
            }
            var snapshot = new JSONObject(output.toString(StandardCharsets.UTF_8.name()));
            snapshot.getJSONArray("rows");
            snapshot.getLong("expiresAt");
            return snapshot.toString();
        }
    }
}

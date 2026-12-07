package app.pulse.mobile;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.Build;
import android.webkit.CookieManager;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Objects;
import java.util.TreeMap;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONException;
import org.json.JSONObject;

public final class TimelineWidgetRefresh extends JobService {
    static final String PATH = "/api/android/timeline";
    private static final int PERIODIC = 6020;
    private static final int REFRESH_NOW = 6021;
    private static final String ENDPOINT = MainActivity.ORIGIN + PATH;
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
        enqueue(context, false);
    }

    static void enqueue(Context context, boolean manual) {
        if (!TimelineWidget.installed(context)) return;
        var scheduler = context.getSystemService(JobScheduler.class);
        var existing = scheduler.getPendingJob(REFRESH_NOW);
        boolean scheduled = existing != null;
        var service = new ComponentName(context, TimelineWidgetRefresh.class);
        if (!scheduled && manual && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            scheduled = scheduler.schedule(new JobInfo.Builder(REFRESH_NOW, service).setExpedited(true).build()) == JobScheduler.RESULT_SUCCESS;
        }
        if (!scheduled) scheduled = scheduler.schedule(new JobInfo.Builder(REFRESH_NOW, service)
                .setMinimumLatency(500).setOverrideDeadline(5_000).build()) == JobScheduler.RESULT_SUCCESS;
        if (manual && scheduled) TimelineWidget.refreshing(context);
    }

    static void cancel(Context context) {
        var scheduler = context.getSystemService(JobScheduler.class);
        scheduler.cancel(REFRESH_NOW);
        scheduler.cancel(PERIODIC);
    }

    @Override public boolean onStartJob(JobParameters job) {
        if (!TimelineWidget.installed(this)) return false;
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
        running.clear();
        executor.shutdownNow();
        super.onDestroy();
    }

    private void refresh() {
        int generation = TimelineWidget.generation();
        long requestedAt = System.currentTimeMillis();
        var cookies = CookieManager.getInstance();
        var sent = cookies.getCookie(ENDPOINT);
        if (sent == null || sent.isEmpty()) {
            int status = TimelineWidget.snapshot(this) == null ? 401 : 0;
            TimelineWidget.accept(this, generation, status, null, requestedAt);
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
            if (status != 200 && status != 401 && status != 403) {
                TimelineWidget.accept(this, generation, 0, null, requestedAt);
                return;
            }
            var snapshot = status == 200 ? readSnapshot(connection) : null;
            // If the WebView switched or refreshed sessions during this request, discard this response.
            synchronized (TimelineWidget.class) {
                if (Thread.currentThread().isInterrupted() || generation != TimelineWidget.generation()) return;
                String current = cookies.getCookie(ENDPOINT);
                var session = sessionCookies(sent);
                if (!(session.isEmpty() ? Objects.equals(sent, current) : session.equals(sessionCookies(current)))) {
                    TimelineWidget.accept(this, generation, 0, null, requestedAt);
                    return;
                }
                for (var header : connection.getHeaderFields().entrySet()) {
                    if ("Set-Cookie".equalsIgnoreCase(header.getKey())) {
                        for (var value : header.getValue()) cookies.setCookie(ENDPOINT, value);
                        cookies.flush();
                    }
                }
                TimelineWidget.accept(this, generation, status, snapshot, requestedAt);
            }
        } catch (IOException | JSONException unavailable) {
            if (!Thread.currentThread().isInterrupted()) TimelineWidget.accept(this, generation, 0, null, requestedAt);
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static TreeMap<String, String> sessionCookies(String header) {
        var session = new TreeMap<String, String>();
        if (header == null) return session;
        for (var cookie : header.split(";")) {
            int equals = cookie.indexOf('=');
            if (equals < 0) continue;
            String name = cookie.substring(0, equals).trim();
            if (name.matches("sb-[A-Za-z0-9_-]+-auth-token(?:\\.\\d+)?")) session.put(name, cookie.substring(equals + 1));
        }
        return session;
    }

    private static JSONObject readSnapshot(HttpsURLConnection connection) throws IOException, JSONException {
        try (var input = connection.getInputStream(); var output = new ByteArrayOutputStream()) {
            var buffer = new byte[4096];
            int read;
            while ((read = input.read(buffer)) != -1) {
                if (output.size() + read > MAX_BYTES) throw new IOException("Timeline response too large");
                output.write(buffer, 0, read);
            }
            return new JSONObject(output.toString(StandardCharsets.UTF_8.name()));
        }
    }
}

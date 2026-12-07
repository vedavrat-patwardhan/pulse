package app.pulse.wear;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.text.InputFilter;
import android.text.InputType;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import app.pulse.reminders.ReminderSchedule.Kind;
import java.text.DateFormat;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final int REQUEST_REMINDER_NOTIFICATIONS = 1;
    private static final int BASE = Color.rgb(16, 22, 17);
    private static final int INK = Color.rgb(242, 246, 237);
    private static final int MUTED = Color.rgb(178, 193, 182);
    private static final int CARD = Color.rgb(34, 47, 37);
    private static final int ACCENT = Color.rgb(200, 243, 130);
    private static final int REST = Color.rgb(150, 222, 212);

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final WearApi api = new WearApi();
    private final java.util.concurrent.ExecutorService network = Executors.newSingleThreadExecutor();
    private SharedPreferences storage;
    private DeviceKey device;
    private WatchReminders reminders;
    private String deviceToken;
    private WorkoutJson.Download cached;
    private boolean busy;
    private boolean showingHome;
    private boolean showingReminders;
    private boolean refreshingReminders;
    private boolean reminderSyncFailed;
    private LinearLayout content;
    private TextView timerText;
    private Workouts.Workout workout;
    private WorkoutClock clock;
    private int quickMinutes;
    private boolean showingSession;

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (clock != null && showingSession) {
                long now = SystemClock.elapsedRealtime();
                if (clock.tick(now)) {
                    content.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);
                    persist();
                    showSession();
                } else if (timerText != null && !clock.finished()) {
                    String text = stepValue(now);
                    if (!timerText.getText().toString().equals(text)) timerText.setText(text);
                }
            }
            handler.postDelayed(this, 150);
        }
    };

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        storage = getSharedPreferences(DeviceKey.PREFERENCES, MODE_PRIVATE);
        device = new DeviceKey(storage);
        deviceToken = device.get();
        reminders = new WatchReminders(this);
        reminders.createChannels();
        ReminderSyncJob.update(this);
        restoreDownload();
        quickMinutes = storage.getInt("quick-minutes", 5);
        restore();
        if (clock == null && deviceToken != null && WatchReminders.OPEN.equals(getIntent().getAction())) {
            showReminders();
        } else if (clock == null) {
            showHome();
            if (deviceToken != null) refreshWorkouts();
        } else showSession();
    }

    @Override protected void onStart() {
        super.onStart();
        handler.post(tick);
    }

    @Override protected void onResume() {
        super.onResume();
        if (showingReminders) {
            reminders.refreshPermissions();
            showReminders();
        }
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (clock == null && deviceToken != null && WatchReminders.OPEN.equals(intent.getAction())) showReminders();
    }

    @Override protected void onStop() {
        handler.removeCallbacks(tick);
        persist();
        super.onStop();
    }

    @Override protected void onDestroy() {
        network.shutdownNow();
        super.onDestroy();
    }

    @Override public void onBackPressed() {
        if (!showingHome) {
            showHome();
        } else {
            super.onBackPressed();
        }
    }

    private void restore() {
        try {
            String snapshot = storage.getString("active-workout", null);
            if (snapshot != null) workout = WorkoutJson.workout(new JSONObject(snapshot));
        } catch (JSONException ignored) {
            storage.edit().remove("active-workout").apply();
        }
        if (workout == null) {
            workout = Workouts.find(storage.getString("active-id", ""), storage.getInt("active-quick-minutes", 5));
        }
        if (workout == null) return;
        long start = storage.getLong("active-start", -1);
        if (start > SystemClock.elapsedRealtime()) start = -1;
        clock = new WorkoutClock(workout.steps(),
            storage.getInt("active-step", 0), storage.getLong("active-worked", 0),
            storage.getLong("active-segment", 0), start);
    }

    private void persist() {
        if (clock == null) return;
        storage.edit()
            .putString("active-workout", WorkoutJson.snapshot(workout))
            .putInt("active-quick-minutes", quickMinutes)
            .putInt("active-step", clock.index())
            .putLong("active-worked", clock.workedMs())
            .putLong("active-segment", clock.segmentMs())
            .putLong("active-start", clock.startedMs())
            .apply();
    }

    private void showHome() {
        beginScreen();
        showingHome = true;
        title("Pulse");
        if (clock != null) {
            action(clock.finished() ? "Save workout" : "Resume workout", ACCENT, this::showSession);
            detail(workout.title(), MUTED);
            return;
        }
        if (deviceToken == null) {
            action("Connect to Pulse", ACCENT, () -> showPairing(""));
        } else {
            action("Water & walk reminders", CARD, this::showReminders);
            if (cached != null) {
                gap(5);
                detail("From Pulse · " + cached.date(), MUTED);
                for (Workouts.Workout saved : cached.workouts()) {
                    action(saved.title(), CARD, () -> select(saved));
                }
            }
            if (cached == null || cached.workouts().isEmpty()) detail("No downloaded workouts yet", MUTED);
            action(busy ? "Checking Pulse…" : "Refresh workouts", CARD, this::refreshWorkouts);
            action("Disconnect watch", CARD, this::confirmDisconnect);
        }
        for (Workouts.Workout preset : Workouts.PRESETS) {
            if (preset.id().equals("breathing")) gap(8);
            action(preset.title() + " · " + preset.caption(), CARD, () -> select(preset));
        }
        action("Quick timer", CARD, this::showQuickTimer);
        if (!recent().isEmpty()) action("Recent workouts", CARD, this::showRecent);
    }

    private void restoreDownload() {
        cached = null;
        if (deviceToken == null) return;
        try {
            String stored = storage.getString("watch-workouts", null);
            if (stored != null) cached = WorkoutJson.download(stored);
        } catch (JSONException ignored) {
            storage.edit().remove("watch-workouts").apply();
        }
    }

    private void showPairing(String message) {
        beginScreen();
        title("Connect to Pulse");
        detail("Get a code in Pulse’s Me → Wear OS.", MUTED);
        var code = new EditText(this);
        code.setSingleLine(true);
        code.setTextSize(16);
        code.setHint("Pairing code");
        code.setContentDescription("Pairing code");
        code.setFilters(new InputFilter[]{new InputFilter.AllCaps(), new InputFilter.LengthFilter(16)});
        code.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        code.setImeOptions(EditorInfo.IME_ACTION_DONE);
        code.setOnEditorActionListener((view, action, event) -> {
            boolean enter = event != null && event.getKeyCode() == KeyEvent.KEYCODE_ENTER && event.getAction() == KeyEvent.ACTION_UP;
            if (action != EditorInfo.IME_ACTION_DONE && !enter) return false;
            submitCode(code);
            return true;
        });
        content.addView(code, new LinearLayout.LayoutParams(-1, -2));
        if (!message.isEmpty()) detail(message, MUTED);
        TextView connect = action("Connect", ACCENT, () -> submitCode(code));
        connect.setEnabled(!busy);
        action("Back", CARD, this::showHome);
    }

    private void submitCode(EditText code) {
        getSystemService(InputMethodManager.class).hideSoftInputFromWindow(code.getWindowToken(), 0);
        connect(code.getText().toString());
    }

    private void connect(String raw) {
        if (busy) return;
        String code = raw.trim().toUpperCase(Locale.ROOT).replace("-", "").replace(" ", "");
        if (!code.matches("[0-9A-HJKMNP-TV-Z]{12}")) {
            showPairing("Enter all 12 characters.");
            return;
        }
        busy = true;
        showPairing("Connecting…");
        network.execute(() -> {
            try {
                JSONObject result = api.pair(code);
                String token = result.getString("token");
                device.save(token, result.getString("expiresAt"));
                runOnUiThread(() -> {
                    if (isDestroyed()) return;
                    boolean restoreReminders = reminders.enabled();
                    reminders.clear();
                    storage.edit().remove("watch-workouts").apply();
                    cached = null;
                    busy = false;
                    deviceToken = token;
                    if (restoreReminders) {
                        reminders.setEnabled(true);
                        showReminders();
                        refreshReminderSchedule();
                    } else {
                        showHome();
                        refreshWorkouts();
                    }
                });
            } catch (Exception error) {
                runOnUiThread(() -> {
                    if (isDestroyed()) return;
                    busy = false;
                    if (!showingHome && clock == null) {
                        showPairing(error instanceof WearApi.ApiException failure ? failure.getMessage() : "Couldn’t connect. Try a new code.");
                    }
                });
            }
        });
    }

    private void refreshWorkouts() {
        if (busy || deviceToken == null) return;
        String token = deviceToken;
        busy = true;
        showHome();
        network.execute(() -> {
            try {
                JSONObject response = api.workouts(token);
                WorkoutJson.Download updated = WorkoutJson.download(response.toString());
                runOnUiThread(() -> {
                    if (isDestroyed() || !token.equals(deviceToken)) return;
                    busy = false;
                    cached = updated;
                    storage.edit().putString("watch-workouts", response.toString()).apply();
                    if (showingHome) showHome();
                });
            } catch (Exception error) {
                runOnUiThread(() -> {
                    if (isDestroyed() || !token.equals(deviceToken)) return;
                    busy = false;
                    if (error instanceof WearApi.ApiException failure && failure.status == 401) disconnect();
                    if (showingHome) {
                        showHome();
                        detail(error instanceof WearApi.ApiException failure ? failure.getMessage() : "Offline. Using downloaded workouts.", MUTED);
                    }
                });
            }
        });
    }

    private void confirmDisconnect() {
        if (busy) return;
        new AlertDialog.Builder(this).setTitle("Disconnect from Pulse?")
            .setNegativeButton("Keep", null)
            .setPositiveButton("Disconnect", (dialog, button) -> {
                disconnect();
                showHome();
            }).show();
    }

    private void disconnect() {
        device.clear();
        reminders.clear();
        deviceToken = null;
        cached = null;
    }

    private void showReminders() {
        beginScreen();
        showingReminders = true;
        title("Reminders");
        if (reminders.enabled() && reminders.needsPairing()) {
            detail("Pair again to give this watch access to your reminder schedule.", MUTED);
            action("Pair again", ACCENT, () -> showPairing(""));
        } else if (reminders.enabled()) {
            showReminderControls();
        } else {
            detail("Get water and walk alerts on this watch, even when your phone is disconnected.", MUTED);
            action("Turn on reminders", ACCENT, () -> {
                reminders.setEnabled(true);
                refreshReminderSchedule();
                if (!reminders.notificationsAllowed()) requestReminderNotifications();
            });
        }
        if (reminders.enabled()) action("Turn off reminders", CARD, () -> {
            reminders.setEnabled(false);
            reminderSyncFailed = false;
            showReminders();
        });
        action("Back", CARD, this::showHome);
    }

    private void showReminderControls() {
        var saved = reminders.cached();
        long next = reminders.next();
        if (next > 0 && saved != null) {
            String time = DateTimeFormatter.ofPattern("EEE h:mm a", Locale.getDefault())
                    .withZone(saved.schedule().zone()).format(Instant.ofEpochMilli(next));
            detail("Next reminder " + time, INK);
        } else if (saved == null) {
            detail(refreshingReminders ? "Downloading schedule…" : "Connect to the internet to download your schedule.", MUTED);
        } else if (reminders.notificationsAllowed()) {
            detail("No reminders scheduled. Check your Water and Movement breaks in Pulse.", MUTED);
        }
        if (reminderSyncFailed && saved != null) detail("Couldn’t refresh. Using the saved schedule.", MUTED);

        if (reminders.notificationsAllowed()) {
            if (!reminders.exactAllowed()) action("Allow exact alarms", ACCENT, () ->
                    openReminderSettings(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, packageUri())));
            action("Water reminder sound", CARD, () ->
                    reminders.alerts.showPicker(this, Kind.WATER, () -> reminders.test(Kind.WATER)));
            action("Walk reminder sound", CARD, () ->
                    reminders.alerts.showPicker(this, Kind.WALK, () -> reminders.test(Kind.WALK)));
        } else {
            action("Allow notifications", ACCENT, this::requestReminderNotifications);
        }
        var refresh = action(refreshingReminders ? "Refreshing…" : "Refresh schedule", CARD, this::refreshReminderSchedule);
        refresh.setEnabled(!refreshingReminders);
    }

    private void refreshReminderSchedule() {
        if (refreshingReminders) return;
        refreshingReminders = true;
        reminderSyncFailed = false;
        showReminders();
        ReminderSyncJob.refresh(this, result -> {
            if (isDestroyed()) return;
            refreshingReminders = false;
            reminderSyncFailed = reminders.enabled() && result == ReminderSyncJob.Result.OFFLINE;
            if (showingReminders) showReminders();
        });
    }

    private void requestReminderNotifications() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                (!storage.getBoolean("asked-reminder-notifications", false)
                        || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) {
            storage.edit().putBoolean("asked-reminder-notifications", true).apply();
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_REMINDER_NOTIFICATIONS);
        } else {
            openReminderSettings(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
        }
    }

    private Uri packageUri() {
        return Uri.fromParts("package", getPackageName(), null);
    }

    private void openReminderSettings(Intent intent) {
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException unavailable) {
            Toast.makeText(this, "Open Pulse’s app settings on the watch.", Toast.LENGTH_SHORT).show();
        }
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_REMINDER_NOTIFICATIONS) {
            reminders.reschedule();
            if (showingReminders) showReminders();
        }
    }

    private void showQuickTimer() {
        beginScreen();
        title("Quick timer");
        TextView minutes = detail(quickMinutes + " min", INK);
        minutes.setTextSize(32);
        var row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER);
        content.addView(row, new LinearLayout.LayoutParams(-1, -2));
        adjust(row, "−", "Decrease time by one minute", -1, minutes);
        adjust(row, "+", "Increase time by one minute", 1, minutes);
        action("Use timer", ACCENT, () -> {
            storage.edit().putInt("quick-minutes", quickMinutes).apply();
            select(Workouts.quick(quickMinutes));
        });
        action("Back", CARD, this::showHome);
    }

    private void adjust(LinearLayout row, String label, String description, int by, TextView minutes) {
        TextView control = button(label, CARD, () -> {
            quickMinutes = Math.max(1, Math.min(120, quickMinutes + by));
            minutes.setText(quickMinutes + " min");
        });
        control.setContentDescription(description);
        var params = new LinearLayout.LayoutParams(dp(54), dp(48));
        params.setMargins(dp(4), dp(4), dp(4), dp(4));
        row.addView(control, params);
    }

    private void select(Workouts.Workout selected) {
        workout = selected;
        clock = new WorkoutClock(selected.steps());
        persist();
        showSession();
    }

    private void showSession() {
        beginScreen();
        showingSession = true;
        if (clock.finished()) {
            title("Workout done");
            detail(workout.title(), MUTED);
            detail(formatSeconds((clock.workedMs() + 500) / 1000) + " elapsed", MUTED);
            action("Save", ACCENT, this::saveWorkout);
            action("Discard", CARD, this::confirmDiscard);
            return;
        }

        Workouts.Step current = clock.current();
        detail(clock.count() > 1 ? (clock.index() + 1) + " / " + clock.count() : workout.title(), MUTED);
        TextView step = detail(current.name(), current.rest() ? REST : INK);
        step.setTextSize(17);
        step.setTypeface(null, Typeface.BOLD);
        timerText = detail(stepValue(SystemClock.elapsedRealtime()), current.rest() ? REST : ACCENT);
        timerText.setAutoSizeTextTypeUniformWithConfiguration(20, 37, 1, TypedValue.COMPLEX_UNIT_SP);
        timerText.setTypeface(Typeface.MONOSPACE);
        timerText.setSingleLine(true);
        timerText.setEllipsize(TextUtils.TruncateAt.END);

        boolean started = clock.running() || clock.index() > 0 || clock.segmentMs() > 0;
        String toggle = clock.running() ? "Pause" : started ? "Resume" : "Play";
        action(toggle, ACCENT, () -> {
            long now = SystemClock.elapsedRealtime();
            if (clock.running()) clock.pause(now); else clock.resume(now);
            persist();
            showSession();
        });
        if (started) {
            action(current.rest() ? "Skip rest" : "Next", CARD, () -> {
                clock.next(SystemClock.elapsedRealtime());
                persist();
                showSession();
            });
        }
        action("Discard workout", CARD, this::confirmDiscard);
        if (clock.running()) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private String stepValue(long now) {
        Workouts.Step step = clock.current();
        if (step.reps() > 0) return step.reps() + " reps";
        return formatSeconds((clock.timeLeft(now) + 999) / 1000);
    }

    private void saveWorkout() {
        JSONArray updated = new JSONArray();
        try {
            updated.put(new JSONObject()
                .put("title", workout.title())
                .put("seconds", (clock.workedMs() + 500) / 1000)
                .put("at", System.currentTimeMillis()));
            List<JSONObject> entries = recent();
            for (int i = 0; i < Math.min(entries.size(), 9); i++) updated.put(entries.get(i));
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
        storage.edit().putString("recent", updated.toString()).remove("active-id").remove("active-workout").apply();
        resetActive();
        showRecent();
    }

    private List<JSONObject> recent() {
        var result = new ArrayList<JSONObject>();
        try {
            var saved = new JSONArray(storage.getString("recent", "[]"));
            for (int i = 0; i < saved.length(); i++) {
                JSONObject entry = saved.optJSONObject(i);
                if (entry != null) result.add(entry);
            }
        } catch (JSONException ignored) {
            // A malformed entry cannot prevent a new workout.
        }
        return result;
    }

    private void showRecent() {
        showingSession = false;
        beginScreen();
        title("Recent");
        for (JSONObject entry : recent()) {
            detail(entry.optString("title"), INK);
            detail(formatSeconds(entry.optLong("seconds")) + " · "
                + DateFormat.getDateInstance(DateFormat.SHORT).format(new Date(entry.optLong("at"))), MUTED);
            gap(6);
        }
        action("Back", CARD, this::showHome);
    }

    private void confirmDiscard() {
        new AlertDialog.Builder(this).setTitle("Discard workout?")
            .setNegativeButton("Keep", null)
            .setPositiveButton("Discard", (dialog, button) -> {
                storage.edit().remove("active-id").remove("active-workout").apply();
                resetActive();
                showHome();
            }).show();
    }

    private void resetActive() {
        clock = null;
        workout = null;
    }

    private void beginScreen() {
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        timerText = null;
        showingHome = false;
        showingSession = false;
        showingReminders = false;
        var scroll = new ScrollView(this);
        scroll.setBackgroundColor(BASE);
        scroll.setFillViewport(true);
        scroll.setVerticalScrollBarEnabled(false);
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER_HORIZONTAL);
        int side = Math.max(dp(24), Math.round(getResources().getDisplayMetrics().widthPixels * 0.16f));
        content.setPadding(side, dp(28), side, dp(28));
        scroll.addView(content);
        setContentView(scroll);
    }

    private void title(String text) {
        TextView view = detail(text, INK);
        view.setTextSize(25);
        view.setTypeface(null, Typeface.BOLD);
        view.setAccessibilityHeading(true);
    }

    private TextView detail(String text, int foreground) {
        var view = new TextView(this);
        view.setTextColor(foreground);
        view.setTextSize(13);
        view.setGravity(Gravity.CENTER);
        view.setText(text);
        content.addView(view, new LinearLayout.LayoutParams(-1, -2));
        return view;
    }

    private void gap(int size) {
        content.addView(new View(this), new LinearLayout.LayoutParams(1, dp(size)));
    }

    private TextView action(String label, int background, Runnable onClick) {
        var params = new LinearLayout.LayoutParams(-1, -2);
        params.topMargin = dp(5);
        TextView view = button(label, background, onClick);
        content.addView(view, params);
        return view;
    }

    private TextView button(String label, int background, Runnable onClick) {
        var view = new android.widget.Button(this);
        view.setAllCaps(false);
        view.setGravity(Gravity.CENTER);
        view.setMinHeight(dp(48));
        view.setMinimumHeight(dp(48));
        view.setTextSize(13);
        view.setTextColor(background == ACCENT ? BASE : INK);
        view.setText(label);
        view.setPadding(dp(8), dp(4), dp(8), dp(4));
        var shape = new GradientDrawable();
        shape.setColor(background);
        shape.setCornerRadius(dp(24));
        view.setBackground(new RippleDrawable(ColorStateList.valueOf(0x307A927D), shape, null));
        view.setOnClickListener(v -> onClick.run());
        return view;
    }

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private static String formatSeconds(long seconds) {
        return String.format(Locale.getDefault(), "%02d:%02d", seconds / 60, seconds % 60);
    }
}

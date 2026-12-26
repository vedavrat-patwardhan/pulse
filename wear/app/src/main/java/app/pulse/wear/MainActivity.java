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
    private boolean checkingLive, claiming;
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
    private boolean showingRecent;
    private final SharedPreferences.OnSharedPreferenceChangeListener onSync = (prefs, key) -> {
        if (showingRecent && key != null && (key.startsWith("upload/") || key.equals("can-upload"))) showRecent();
    };
    private Session session;
    private TextView live, more;
    private HeartGraph graph;
    private int displayed;
    private String breakMode;
    private int fixed;

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (clock != null && showingSession) {
                long now = SystemClock.elapsedRealtime();
                if (clock.index() != displayed && !session.closing) {
                    showSession();
                } else if (session.service == null && clock.due(now)) {
                    session.advance(false, false);
                    content.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);
                    persist();
                    showSession();
                } else if (timerText != null && !clock.finished()) {
                    updateReadings();
                    String text = stepValue(now);
                    if (!timerText.getText().toString().equals(text)) timerText.setText(text);
                }
            }
            handler.postDelayed(this, 250);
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
        breakMode = storage.getString("mode", "plan");
        fixed = storage.getInt("fixed", 60);
        UploadJob.schedule(this);
        restore();
        if (Build.VERSION.SDK_INT >= 33)
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::onBackPressed);
        if (clock == null && deviceToken != null && WatchReminders.OPEN.equals(getIntent().getAction())) {
            showReminders();
        } else if (clock == null) {
            showHome();
            if (deviceToken != null) refreshWorkouts();
        } else showSession();
    }

    @Override protected void onStart() {
        super.onStart();
        storage.registerOnSharedPreferenceChangeListener(onSync);
        handler.post(tick);
    }

    @Override protected void onResume() {
        super.onResume();
        if (showingRecent) showRecent();
        if (showingHome && deviceToken != null && clock == null &&
            (cached == null || !cached.date().equals(java.time.LocalDate.now().toString()))) refreshWorkouts();
        if (showingReminders) {
            reminders.refreshPermissions();
            showReminders();
        }
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (clock != null) showSession();
        if (clock == null && deviceToken != null && WatchReminders.OPEN.equals(intent.getAction())) showReminders();
    }

    @Override protected void onStop() {
        storage.unregisterOnSharedPreferenceChangeListener(onSync);
        handler.removeCallbacks(tick);
        persist();
        super.onStop();
    }

    @Override protected void onDestroy() {
        network.shutdownNow();
        super.onDestroy();
    }

    @Override public void onBackPressed() {
        if (claiming) return;
        if (!showingHome) {
            showHome();
        } else {
            moveTaskToBack(true);
        }
    }

    private void restore() {
        session = Session.restore(storage);
        if (session == null) return;
        workout = session.workout;
        clock = session.clock;
        if (session.data.has("trackingEnabled")) startRecorder();
    }

    private void persist() {
        if (session != null) session.persist();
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
            if (!storage.getBoolean("can-upload", false)) {
                action("Pair to sync workouts", ACCENT, () -> showPairing(""));
            }
            if (storage.getBoolean("can-upload",false))
                action(checkingLive ? "Checking phone…" : "Continue from phone", ACCENT, this::checkPhone);
            if (!recent().isEmpty()) action("Recent workouts", CARD, this::showRecent);
            if (cached != null) {
                gap(5);
                detail("From Pulse · " + cached.date(), MUTED);
                for (Workouts.Workout saved : cached.workouts()) {
                    boolean today = saved.caption().equals("Today’s programme") && cached.date().equals(java.time.LocalDate.now().toString());
                    String time = saved.caption().startsWith("Today · ") ? saved.caption().substring(8) + " · " : "";
                    action(time + (today ? "Today · " : saved.caption().equals("Completed today") ? "Done · " : "") +
                        saved.title(), today ? ACCENT : CARD, () -> select(saved));
                }
            }
            if (cached == null || cached.workouts().isEmpty()) detail("No downloaded workouts yet", MUTED);
            action(busy ? "Checking Pulse…" : "Refresh workouts", CARD, this::refreshWorkouts);
            action("Water & walk reminders", CARD, this::showReminders);
        }
        if (deviceToken == null && !recent().isEmpty()) action("Recent workouts", CARD, this::showRecent);
        for (Workouts.Workout preset : Workouts.PRESETS) {
            if (preset.id().equals("breathing")) gap(8);
            action(preset.title() + " · " + preset.caption(), CARD, () -> select(preset));
        }
        action("Quick timer", CARD, this::showQuickTimer);
        if (deviceToken != null) action("Disconnect watch", CARD, this::confirmDisconnect);
    }

    private void checkPhone() {
        if (checkingLive || deviceToken == null || clock != null) return;
        checkingLive=true;
        String token=deviceToken;
        showHome();
        network.execute(()->{
            Workouts.Workout offered=null;
            String message="No handoff yet. Tap Send to watch in Pulse Gym.";
            try {
                var result=api.live(token,null);
                if(!result.getString("owner").equals(storage.getString("owner","")))throw new JSONException("Account changed");
                if (result.optBoolean("retry") && !storage.contains("claim/"+result.getString("owner")+"/"+result.getString("transfer")))
                    message="Another watch has this workout.";
                else if(result.optBoolean("available"))offered=WorkoutJson.workout(result.getJSONObject("workout"));
            } catch(Exception e){message="Could not check phone. Check internet and pairing.";}
            final var found=offered;
            final String info=message;
            runOnUiThread(()->{
                checkingLive=false;
                if(isDestroyed() || !showingHome || clock!=null || !token.equals(deviceToken))return;
                if(found!=null){select(found);return;}
                beginScreen();
                title("Phone workout");
                detail(info,MUTED);
                action("Try again",ACCENT,this::checkPhone);
                action("Back",CARD,this::showHome);
            });
        });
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
                device.save(token, result.getString("expiresAt"), result.getString("owner"));
                UploadJob.schedule(this);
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
                        refreshWorkouts();
                        ReminderSyncJob.refresh(this, ignored -> {});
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
                    storage.edit().putString("watch-workouts", response.toString())
                        .putString("owner", response.optString("owner")).apply();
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
        if (requestCode == 2 && workout != null && clock == null) {
            startPlayer(true);
        } else if (requestCode == REQUEST_REMINDER_NOTIFICATIONS) {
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
        beginScreen();
        detail(selected.caption(), REST);
        title(selected.title());
        int count = 0, seconds = 0;
        for (var s : selected.withBreaks(breakMode, fixed).steps()) {
            if (!s.rest()) count++;
            if (!s.rest() || !breakMode.equals("manual")) seconds += s.seconds();
        }
        detail(count + (count == 1 ? " interval" : " intervals") + (seconds > 0 ? " · " + formatSeconds(seconds) + " timed" : ""), MUTED);
        action("Start workout", ACCENT, this::askSensors);
        String label = switch (breakMode) {
            case "manual" -> "Wait for tap";
            case "fixed" -> fixed + "s auto";
            default -> "As planned";
        };
        if (count > 1) action("Rest · " + label, CARD, this::breakOptions);
        gap(8);
        detail("Your sequence", REST);
        var steps = selected.steps();
        for (int i = 0, order = 1; i < steps.size(); i++) {
            var s = steps.get(i);
            if (s.rest()) continue;
            gap(6);
            detail(order++ + ". " + s.name(), INK);
            String rest = "";
            if (i + 1 < steps.size()) {
                var next = steps.get(i + 1);
                rest = switch (breakMode) {
                    case "manual" -> " · wait";
                    case "fixed" -> " · rest " + fixed + "s";
                    default -> next.rest() ? " · rest " + next.seconds() + "s" : "";
                };
            }
            detail((s.reps() > 0 ? s.reps() + " reps" : formatSeconds(s.seconds())) + (s.kg() > 0 ? " · " + s.kg() + " kg" : "") + rest, MUTED);
        }
        if (count > 1) action("Start workout", ACCENT, this::askSensors);
        action("Back", CARD, this::showHome);
    }

    private void breakOptions() {
        beginScreen();
        title("Breaks");
        detail("Count down automatically or start each interval when ready.", MUTED);
        action("As planned", CARD, () -> choose("plan", fixed));
        action("Wait for tap", CARD, () -> choose("manual", fixed));
        for (int sec : new int[]{15, 30, 45, 60, 90, 120, 180}) {
            action("Auto · " + sec + "s", CARD, () -> choose("fixed", sec));
        }
        action("Back", CARD, () -> select(workout));
    }

    private void choose(String mode, int seconds) {
        fixed = seconds;
        breakMode = mode;
        storage.edit().putInt("fixed", seconds).putString("mode", mode).apply();
        select(workout);
    }

    private boolean allowed(String permission) {
        return checkSelfPermission(permission) == android.content.pm.PackageManager.PERMISSION_GRANTED;
    }

    private void askSensors() {
        if (allowed(WorkoutService.HEART) && allowed(WorkoutService.MOTION)) {
            startPlayer(true);
            return;
        }
        beginScreen();
        title("Tracking");
        detail("Use heart rate and movement during this workout. Saving syncs results with your paired Pulse profile and Tempo.", MUTED);
        action("Use sensors", ACCENT, () -> {
            var permissions = new ArrayList<String>();
            if (!allowed(WorkoutService.MOTION)) permissions.add(WorkoutService.MOTION);
            if (!allowed(WorkoutService.HEART)) permissions.add(WorkoutService.HEART);
            requestPermissions(permissions.toArray(new String[0]), 2);
        });
        action("Timer only", CARD, () -> startPlayer(false));
        action("Permissions", CARD, () -> openReminderSettings(
            new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri())));
        action("Back", CARD, () -> select(workout));
    }

    private void startPlayer(boolean track) {
        if (clock != null || workout == null) return;
        if (workout.id().startsWith("live-")) {
            if (claiming || deviceToken==null) return;
            claiming=true;
            String token=deviceToken;
            String owner=storage.getString("owner","");
            String transfer=workout.id().substring(5);
            String key="claim/"+owner+"/"+transfer;
            String id=storage.getString(key, java.util.UUID.randomUUID().toString());
            storage.edit().putString(key,id).apply();
            beginScreen();
            title("Connecting…");
            network.execute(()->{
                try {
                    api.live(token,new JSONObject().put("owner",owner).put("transfer",transfer)
                        .put("id",id).put("action","claim"));
                    runOnUiThread(()->{
                        claiming=false;
                        if(isDestroyed() || !token.equals(deviceToken) || clock!=null)return;
                        beginPlayer(track,id);
                        storage.edit().remove(key).apply();
                    });
                }catch(Exception error){
                    runOnUiThread(()->{
                        claiming=false;
                        if(isDestroyed())return;
                        beginScreen();
                        title("Not connected");
                        detail("Check your connection and phone workout.",MUTED);
                        action("Retry",ACCENT,()->startPlayer(track));
                        action("Back",CARD,this::showHome);
                    });
                }
            });
            return;
        }
        beginPlayer(track,null);
    }

    private void beginPlayer(boolean track,String claim) {
        workout = workout.withBreaks(breakMode, fixed);
        session = Session.begin(storage, workout, breakMode, deviceToken == null ? "" : storage.getString("owner", ""),claim);
        clock = session.clock;
        if (track) {
            session.enableTracking();
            startRecorder();
        }
        showSession();
    }

    private void startRecorder() {
        if (session.service != null || clock.finished()) return;
        if (!allowed(WorkoutService.HEART) && !allowed(WorkoutService.MOTION)) {
            session.status = "No sensor permission";
            return;
        }
        try {
            startForegroundService(new Intent(this, WorkoutService.class));
        } catch (RuntimeException e) {
            session.status = "Sensors unavailable";
        }
    }

    private void showSession() {
        beginScreen();
        showingSession = true;
        displayed = clock.index();
        if (clock.finished()) {
            title("Workout done");
            detail(workout.title(), MUTED);
            if (session.closing) {
                detail("Finishing sensor sync…", REST);
                displayed = -1;
                return;
            }
            if (session.hasWork()) {
                stats(session.data);
                action(session.owner.isEmpty() ? "Save on watch" : "Save & sync", ACCENT, this::saveWorkout);
                if (!session.owner.isEmpty() && !storage.getBoolean("can-upload", false))
                    detail("Pair again after saving to enable upload.", MUTED);
            } else detail("No completed intervals", MUTED);
            action("Discard", CARD, this::confirmDiscard);
            return;
        }
        var current = clock.current();
        boolean rest = current.rest();
        if (!clock.running()) detail("Paused", MUTED);
        content.setPadding(content.getPaddingLeft(), dp(24), content.getPaddingRight(), dp(28));
        var step = detail(rest ? (clock.waitForTap ? "Open rest" : "Rest") : current.name(), rest ? REST : INK);
        step.setTextSize(15);
        step.setMaxLines(2);
        step.setEllipsize(android.text.TextUtils.TruncateAt.END);
        step.setTypeface(null, Typeface.BOLD);
        if (!rest) {
            var demo = ExerciseDemo.create(this, current.name(), clock.running());
            if (demo != null) content.addView(demo, new LinearLayout.LayoutParams(-1, dp(58)));
        }
        timerText = detail(stepValue(SystemClock.elapsedRealtime()), rest ? REST : ACCENT);
        timerText.setTextSize(23);
        timerText.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        live = detail("", 0xffffa490);
        updateReadings();

        if (clock.running()) {
            if (rest && !clock.waitForTap) {
                action("+30 seconds", CARD, () -> { clock.extraSec += 30; persist(); showSession(); });
                action("Wait for tap", CARD, () -> { clock.waitForTap = true; persist(); showSession(); });
            }
            action(rest ? "Start next" : current.reps() > 0 ? "Confirm set" : "Done", ACCENT, () -> advance(false, false));
        }
        if (!rest) {
            int set = 0, total = 0;
            for (int i = 0; i < clock.count(); i++) {
                var other = workout.steps().get(i);
                if (other.rest() || !other.name().equals(current.name())) continue;
                total++;
                if (i <= clock.index()) set++;
            }
            if (total > 1 && !current.cue().startsWith("Set ")) detail("Set " + set + " of " + total, REST);
        }
        if (!current.cue().isEmpty()) detail(current.cue(), MUTED);
        if (session.data.has("transfer")) detail(session.link.offline ? "Recording offline" : "Linked to phone",REST);
        if (current.name().length() > 28) detail(current.name(), INK);
        if (current.reps() > 0) {
            var actual = detail(setLabel(), INK);
            var row = new LinearLayout(this);
            row.setGravity(Gravity.CENTER);
            content.addView(row);
            for (int by : new int[]{-1, 1}) {
                var control = button(by < 0 ? "− rep" : "+ rep", CARD, () -> {
                    session.reps = Math.max(1, Math.min(1000, session.reps + by));
                    timerText.setText(stepValue(SystemClock.elapsedRealtime()));
                    actual.setText(setLabel());
                    persist();
                });
                row.addView(control, new LinearLayout.LayoutParams(dp(60), dp(48)));
            }
            action("Edit weight", CARD, this::editWeight);
        }
        action(clock.running() ? "Pause" : "Resume", clock.running() ? CARD : ACCENT, () -> {
            long now = SystemClock.elapsedRealtime();
            if (clock.running()) clock.pause(now); else clock.resume(now);
            if (session.service != null) session.service.syncPause();
            persist();
            showSession();
        });
        if (clock.index() + 1 < clock.count()) {
            var next = workout.steps().get(clock.index() + 1);
            detail("Next · " + next.name() + (next.rest() ? session.data.optString("mode").equals("manual") ? " on tap" : " " + next.seconds() + "s" : ""), MUTED);
        }
        more = detail("", REST);
        graph = new HeartGraph(this, session.heart, 1);
        content.addView(graph, new LinearLayout.LayoutParams(-1, dp(58)));
        updateReadings();
        action("Restart interval", CARD, () -> {
            boolean paused = !clock.running();
            clock.restart(SystemClock.elapsedRealtime());
            if (paused && session.service != null) session.service.syncPause();
            persist();
            showSession();
        });
        if (!rest) action("Skip exercise", CARD, () -> advance(true, false));
        if (session.hasWork()) action("Finish early", CARD, () -> {
            if (clock.running()) {
                clock.pause(SystemClock.elapsedRealtime());
                if (session.service != null) session.service.syncPause();
                persist();
                showSession();
            }
            new AlertDialog.Builder(this).setTitle("End here?").setMessage("Keep completed sets and skip the remaining intervals.")
                .setPositiveButton("Finish", (d, b) -> advance(true, true)).setNegativeButton("Keep going", null).show();
        });
        action("Discard workout", CARD, this::confirmDiscard);
        if (clock.running()) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private String setLabel() {
        return session.reps + " × " + (session.kg < 0 ? "weight unset" : session.kg + " kg");
    }

    private void editWeight() {
        var field = new EditText(this);
        field.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL);
        field.setHint("kg");
        if (session.kg >= 0) field.setText(String.valueOf(session.kg));
        field.selectAll();
        new AlertDialog.Builder(this).setTitle("Weight in kg").setView(field)
            .setPositiveButton("Set", (dialog, which) -> {
                try {
                    double kg = Double.parseDouble(field.getText().toString().replace(',', '.'));
                    if (!Double.isFinite(kg) || kg < 0 || kg > 1000) throw new NumberFormatException();
                    session.kg = kg;
                    persist();
                    showSession();
                } catch (NumberFormatException e) { Toast.makeText(this, "Check weight", Toast.LENGTH_SHORT).show(); }
            }).setNeutralButton("Clear", (dialog, which) -> { session.kg = -1; persist(); showSession(); })
            .setNegativeButton("Cancel", null).show();
    }

    private void advance(boolean skip, boolean finish) {
        boolean paused = !clock.running();
        session.advance(skip, finish);
        if (paused && session.service != null && clock.running()) session.service.syncPause();
        showSession();
    }

    private String stepValue(long now) {
        var step = clock.current();
        if (step.reps() > 0) return session.reps + " reps";
        if (clock.waitForTap) return formatSeconds(clock.elapsed(now) / 1000);
        return formatSeconds((clock.timeLeft(now) + 999) / 1000);
    }

    private void updateReadings() {
        if (live == null || clock == null || clock.finished()) return;
        session.link.publish(session,false);
        long now = SystemClock.elapsedRealtime();
        String pulse = session.bpm != 0 && now - session.lastReading <= 15000
            ? "♥ " + session.bpm + " bpm" : session.status;
        var step = clock.current();
        if (step.inSec() > 0 && step.outSec() > 0) {
            long phase = clock.elapsed(now) / 1000 % (step.inSec() + step.outSec());
            pulse = (phase < step.inSec() ? "In " + (step.inSec() - phase) : "Out " + (step.inSec() + step.outSec() - phase)) + " · " + pulse;
        }
        if (step.inSec() == 0) pulse = (clock.index() + 1) + "/" + clock.count() + " · " + pulse;
        if (!live.getText().toString().equals(pulse)) live.setText(pulse);
        if (graph != null) {
            graph.setVisibility(session.heart.length() == 0 ? View.GONE : View.VISIBLE);
            graph.update((int)((now - session.origin) / 1000));
        }
        if (more != null) {
            String text = formatSeconds((clock.workedMs() + clock.elapsed(now)) / 1000) + " elapsed\n" + metrics(session.data);
            if (!more.getText().toString().equals(text)) more.setText(text);
        }
    }

    private String metrics(JSONObject data) {
        var parts = new ArrayList<String>();
        String[] keys = {"steps", "kcal", "meters", "ascent", "floors", "detectedReps", "cadence", "speed"};
        String[] units = {" steps", " kcal", " m", " m climbed", " floors", " detected reps", " steps/min", " m/s"};
        for (int i = 0; i < keys.length; i++)
            if (data.has(keys[i])) parts.add(data.optString(keys[i]) + units[i]);
        return String.join(" · ", parts);
    }

    private void stats(JSONObject data) {
        long elapsed = (data.optLong("end") - data.optLong("start")) / 1000;
        int work = 0, rest = 0, done = 0;
        var segments = data.optJSONArray("segments");
        for (int i = 0; i < segments.length(); i++) {
            var s = segments.optJSONObject(i);
            if (s.optBoolean("skipped")) continue;
            if (s.optBoolean("rest")) rest += s.optInt("seconds");
            else {
                work += s.optInt("seconds");
                done++;
            }
        }
        detail(formatSeconds(elapsed), ACCENT).setTextSize(26);
        detail(done + " done · " + formatSeconds(work) + " work\n" + formatSeconds(rest) + " rest", INK);
        var heart = data.optJSONArray("heart");
        if (heart.length() > 0) {
            int sum = 0, high = 0, low = 250;
            for (int i = 0; i < heart.length(); i++) {
                int bpm = heart.optJSONArray(i).optInt(1);
                sum += bpm;
                high = Math.max(high, bpm);
                low = Math.min(low, bpm);
            }
            gap(5);
            detail("♥ " + Math.round((float)sum / heart.length()) + " avg bpm", 0xffffa490);
            content.addView(new HeartGraph(this, heart, (int)elapsed), new LinearLayout.LayoutParams(-1, dp(60)));
            detail(low + " low · " + high + " peak", INK);
        } else detail("No pulse recorded", MUTED);
        detail(metrics(data), REST);
    }

    private String recentKey() {
        String owner = deviceToken == null ? "" : storage.getString("owner", "");
        return owner.isEmpty() ? "recent" : "recent/" + owner;
    }

    private void saveWorkout() {
        if (session.closing || !session.hasWork()) return;
        var updated = new JSONArray().put(session.data);
        var entries = recent();
        for (int i = 0; i < Math.min(entries.size(), 9); i++) updated.put(entries.get(i));
        var edit = storage.edit().putString(recentKey(), updated.toString());
        if (!session.owner.isEmpty())
            edit.putString(UploadJob.prefix(session.owner) + session.data.optString("id"), session.data.toString());
        boolean handoff = session.data.has("transfer");
        session.clear(edit);
        if (handoff) UploadJob.sendNow(storage);
        resetActive();
        UploadJob.schedule(this);
        showRecent();
    }

    private List<JSONObject> recent() {
        var result = new ArrayList<JSONObject>();
        try {
            var saved = new JSONArray(storage.getString(recentKey(), "[]"));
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
        showingRecent = true;
        title("Recent");
        if (deviceToken != null) {
            int count = UploadJob.pending(storage);
            if (count > 0) {
                detail(count + " waiting to sync", REST);
                if (storage.getBoolean("can-upload", false))
                    action("Retry sync", CARD, () -> {
                        UploadJob.schedule(this);
                        Toast.makeText(this, "Sync requested", Toast.LENGTH_SHORT).show();
                    });
                else action("Pair to sync", ACCENT, () -> showPairing(""));
            } else if (!storage.getString("owner", "").isEmpty()) detail("Synced with Pulse", REST);
        }
        for (JSONObject entry : recent()) {
            if (entry.has("segments")) {
                action(entry.optString("title") + " · " + DateFormat.getDateInstance(DateFormat.SHORT)
                    .format(new Date(entry.optLong("start"))), CARD, () -> {
                    beginScreen();
                    title(entry.optString("title"));
                    stats(entry);
                    var list = entry.optJSONArray("segments");
                    for (int i = 0; i < list.length(); i++) {
                        var part = list.optJSONObject(i);
                        gap(6);
                        detail(part.optString("name"), INK);
                        detail(part.optBoolean("skipped") ? "Skipped" : formatSeconds(part.optInt("seconds"))
                            + (part.has("reps") ? " · " + part.optInt("reps") + " reps" : "")
                            + (part.has("kg") ? " · " + part.optString("kg") + " kg" : ""), MUTED);
                    }
                    action("Back", CARD, this::showRecent);
                });
                continue;
            }
            detail(entry.optString("title"), INK);
            detail(formatSeconds(entry.optLong("seconds")) + " · "
                + DateFormat.getDateInstance(DateFormat.SHORT).format(new Date(entry.optLong("at"))), MUTED);
            gap(6);
        }
        action("Back", CARD, () -> { showHome(); refreshWorkouts(); });
    }

    private void confirmDiscard() {
        new AlertDialog.Builder(this).setTitle("Discard workout?")
            .setNegativeButton("Keep", null)
            .setPositiveButton("Discard", (dialog, button) -> {
                if (session.service != null) session.service.finish();
                session.link.publish(session,true);
                session.clear(storage.edit());
                resetActive();
                showHome();
            }).show();
    }

    private void resetActive() {
        session = null;
        clock = null;
        workout = null;
    }

    private void beginScreen() {
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        graph = null;
        live = more = null;
        timerText = null;
        showingHome = false;
        showingRecent = false;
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
        view.setOnClickListener(v -> {
            // The service may have advanced between the last frame and this tap.
            if (showingSession && clock != null && displayed != clock.index()) showSession();
            else onClick.run();
        });
        return view;
    }

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private static String formatSeconds(long seconds) {
        return String.format(Locale.getDefault(), "%02d:%02d", seconds / 60, seconds % 60);
    }
}

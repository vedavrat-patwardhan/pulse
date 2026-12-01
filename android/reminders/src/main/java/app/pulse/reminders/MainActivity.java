package app.pulse.reminders;

import android.Manifest;
import android.app.Activity;
import android.app.TimePickerDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.format.DateFormat;
import android.view.View;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;

public final class MainActivity extends Activity {
    private static final int[] INTERVALS = {0, 15, 30, 45, 60, 90, 120, 180};
    private static final int NOTIFICATIONS_REQUEST = 1;
    private static final int INK = Color.rgb(237, 247, 239);
    private static final int MUTED = Color.rgb(180, 203, 189);
    private static final int SURFACE = Color.rgb(31, 45, 38);
    private static final int ACCENT = Color.rgb(169, 234, 194);
    private ReminderAlarms alarms;
    private Spinner water;
    private Spinner walk;
    private int fromMinute;
    private int untilMinute;
    private TextView status;
    private Button startTime;
    private Button endTime;
    private Button notificationSettings;
    private Button alarmSettings;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        alarms = new ReminderAlarms(this);
        alarms.createChannels();
        var saved = alarms.load();
        fromMinute = saved.fromMinute();
        untilMinute = saved.untilMinute();

        var scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        var content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(24), dp(24), dp(24), dp(24));
        scroll.addView(content);
        setContentView(scroll);

        add(content, label(getString(R.string.app_name), 30, INK, true), 0);
        add(content, label(getString(R.string.intro), 16, MUTED, false), 4);

        var options = card();
        add(content, options, 22);
        water = interval(options, getString(R.string.water), saved.waterInterval(), 0);
        walk = interval(options, getString(R.string.walk), saved.walkInterval(), 12);
        add(options, label(getString(R.string.hours), 17, INK, true), 16);
        startTime = button("", () -> pickTime(true));
        endTime = button("", () -> pickTime(false));
        updateTimeLabels();
        add(options, startTime, 6);
        add(options, endTime, 0);

        var save = button(getString(R.string.save), this::save);
        save.setBackgroundTintList(ColorStateList.valueOf(ACCENT));
        save.setTextColor(Color.rgb(16, 23, 20));
        add(content, save, 14);
        status = label("", 15, MUTED, false);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        add(content, status, 10);
        notificationSettings = button(getString(R.string.notification_settings), () -> startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())));
        alarmSettings = button(getString(R.string.alarm_settings), this::openAlarmSettings);
        add(content, notificationSettings, 6);
        add(content, alarmSettings, 6);
        add(content, button(getString(R.string.open_pulse), this::openPulse), 14);
    }

    @Override
    protected void onResume() {
        super.onResume();
        refreshStatus();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == NOTIFICATIONS_REQUEST) refreshStatus();
    }

    private void save() {
        int waterMinutes = INTERVALS[water.getSelectedItemPosition()];
        int walkMinutes = INTERVALS[walk.getSelectedItemPosition()];
        boolean enabled = waterMinutes > 0 || walkMinutes > 0;
        if (enabled && fromMinute == untilMinute) {
            Toast.makeText(this, R.string.same_time, Toast.LENGTH_SHORT).show();
            return;
        }
        alarms.save(new ReminderSchedule(fromMinute, untilMinute, waterMinutes, walkMinutes));
        if (enabled && !alarms.notificationsAllowed() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATIONS_REQUEST);
        }
        refreshStatus();
    }

    private void refreshStatus() {
        var saved = alarms.load();
        boolean enabled = saved.waterInterval() > 0 || saved.walkInterval() > 0;
        boolean allowed = alarms.notificationsAllowed();
        boolean exact = alarms.exactAlarmsAllowed();
        var next = alarms.reschedule();
        notificationSettings.setVisibility(enabled && !allowed ? View.VISIBLE : View.GONE);
        alarmSettings.setVisibility(enabled && allowed && !exact ? View.VISIBLE : View.GONE);
        if (!enabled) {
            status.setText(R.string.reminders_off);
        } else if (!allowed) {
            status.setText(R.string.notification_permission);
        } else if (next != null) {
            var local = next.time().atZone(ZoneId.systemDefault());
            String when = local.format(DateTimeFormatter.ofPattern("EEE, " + timePattern()));
            String timing = getString(exact ? R.string.exact_timing : R.string.flexible_timing);
            status.setText(getString(R.string.next_reminder, when, timing));
        } else {
            status.setText(R.string.choose_hours);
        }
    }

    private void pickTime(boolean start) {
        int minute = start ? fromMinute : untilMinute;
        new TimePickerDialog(this, (view, hour, min) -> {
            if (start) fromMinute = hour * 60 + min;
            else untilMinute = hour * 60 + min;
            updateTimeLabels();
        }, minute / 60, minute % 60, DateFormat.is24HourFormat(this)).show();
    }

    private void updateTimeLabels() {
        var format = DateTimeFormatter.ofPattern(timePattern());
        startTime.setText(getString(R.string.from_time, LocalTime.ofSecondOfDay(fromMinute * 60L).format(format)));
        endTime.setText(getString(R.string.until_time, LocalTime.ofSecondOfDay(untilMinute * 60L).format(format)));
    }

    private String timePattern() {
        return DateFormat.is24HourFormat(this) ? "HH:mm" : "h:mm a";
    }

    private void openAlarmSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.fromParts("package", getPackageName(), null)));
        }
    }

    private void openPulse() {
        try {
            startActivity(ReminderAlarms.openPulse());
        } catch (ActivityNotFoundException ignored) {
            Toast.makeText(this, R.string.browser_fallback, Toast.LENGTH_LONG).show();
        }
    }

    private Spinner interval(LinearLayout parent, String title, int selected, int margin) {
        var picker = new Spinner(this, Spinner.MODE_DROPDOWN);
        picker.setId(View.generateViewId());
        var name = label(title, 17, INK, true);
        name.setLabelFor(picker.getId());
        add(parent, name, margin);
        String[] choices = new String[INTERVALS.length];
        choices[0] = getString(R.string.interval_off);
        int initial = 0;
        for (int i = 1; i < INTERVALS.length; i++) {
            choices[i] = getString(R.string.interval_minutes, INTERVALS[i]);
            if (INTERVALS[i] == selected) initial = i;
        }
        var adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, choices);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        picker.setAdapter(adapter);
        picker.setSelection(initial);
        picker.setMinimumHeight(dp(48));
        add(parent, picker, 0);
        return picker;
    }

    private LinearLayout card() {
        var result = new LinearLayout(this);
        result.setOrientation(LinearLayout.VERTICAL);
        result.setPadding(dp(18), dp(16), dp(18), dp(14));
        var shape = new GradientDrawable();
        shape.setCornerRadius(dp(22));
        shape.setColor(SURFACE);
        result.setBackground(shape);
        return result;
    }

    private TextView label(String text, int size, int color, boolean bold) {
        var view = new TextView(this);
        view.setText(text);
        view.setTextSize(size);
        view.setTextColor(color);
        if (bold) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return view;
    }

    private Button button(String text, Runnable action) {
        var view = new Button(this);
        view.setAllCaps(false);
        view.setText(text);
        view.setOnClickListener(v -> action.run());
        return view;
    }

    private void add(LinearLayout parent, View view, int topMargin) {
        var params = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        params.topMargin = dp(topMargin);
        parent.addView(view, params);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}

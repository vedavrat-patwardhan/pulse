package app.pulse.mobile;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import java.time.DateTimeException;
import java.time.Instant;
import org.json.JSONException;
import org.json.JSONObject;

final class ReminderAlarms {
    static final String ACTION_RING = "app.pulse.reminders.RING";
    private static final String WATER_CHANNEL = "water";
    private static final String WALK_CHANNEL = "walk";
    private static final int INTENT_FLAGS = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
    private final Context context;
    private final AlarmManager alarms;
    private final NotificationManager notifications;
    private final SharedPreferences prefs;

    ReminderAlarms(Context context) {
        this.context = context;
        alarms = context.getSystemService(AlarmManager.class);
        notifications = context.getSystemService(NotificationManager.class);
        prefs = context.getSharedPreferences("reminders", Context.MODE_PRIVATE);
    }

    void createChannels() {
        notifications.createNotificationChannel(new NotificationChannel(WATER_CHANNEL, context.getString(R.string.water), NotificationManager.IMPORTANCE_DEFAULT));
        notifications.createNotificationChannel(new NotificationChannel(WALK_CHANNEL, context.getString(R.string.walk), NotificationManager.IMPORTANCE_DEFAULT));
    }

    private ReminderConfig load() {
        String raw = prefs.getString("config", null);
        if (raw == null) return null;
        try {
            return ReminderConfig.fromJson(new JSONObject(raw));
        } catch (JSONException | DateTimeException | IllegalArgumentException invalid) {
            return null;
        }
    }

    void save(JSONObject settings) throws JSONException {
        var config = ReminderConfig.fromJson(settings);
        String raw = settings.toString();
        if (raw.equals(prefs.getString("config", null))) return;
        var previous = load();
        if (previous != null && !previous.owner().equals(config.owner())) clear();
        prefs.edit().putString("config", raw).apply();
        reschedule();
    }

    void clear() {
        prefs.edit().remove("config").apply();
        notifications.cancel(1);
        notifications.cancel(2);
        reschedule();
    }

    boolean configured() {
        return prefs.contains("config");
    }

    boolean notificationsAllowed() {
        return notifications.areNotificationsEnabled();
    }

    boolean exactAlarmsAllowed() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms();
    }

    void reschedule() {
        var config = notificationsAllowed() ? load() : null;
        var next = config == null ? null : config.schedule().nextAfter(Instant.now());
        long trigger = next == null ? 0 : next.time().toEpochMilli();
        prefs.edit().putLong("scheduled", trigger).apply();
        Intent intent = new Intent(context, ReminderReceiver.class).setAction(ACTION_RING).putExtra("time", trigger);
        PendingIntent pending = PendingIntent.getBroadcast(context, 0, intent, INTENT_FLAGS);
        if (next == null) {
            alarms.cancel(pending);
            pending.cancel();
        } else {
            schedule(trigger, pending);
        }
    }

    private void schedule(long trigger, PendingIntent pending) {
        if (exactAlarmsAllowed()) {
            try {
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pending);
                return;
            } catch (SecurityException revoked) {
                // Access may have changed since the permission check.
            }
        }
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pending);
    }

    void deliver(long trigger) {
        if (trigger <= 0 || trigger != prefs.getLong("scheduled", 0)) return;
        var config = notificationsAllowed() ? load() : null;
        if (config != null) {
            var due = config.schedule().dueAt(Instant.ofEpochMilli(trigger), Instant.now());
            if (due.contains(ReminderSchedule.Kind.WATER)) {
                notify(1, WATER_CHANNEL, R.string.water, R.string.water_body);
            }
            if (due.contains(ReminderSchedule.Kind.WALK)) {
                notify(2, WALK_CHANNEL, R.string.walk_title, R.string.walk_body);
            }
        }
        reschedule();
    }

    private void notify(int id, String channel, int title, int body) {
        var openPulse = new Intent(context, MainActivity.class).setAction(MainActivity.ACTION_REMINDER)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        var content = PendingIntent.getActivity(context, 0, openPulse, INTENT_FLAGS);
        notifications.notify(id, new Notification.Builder(context, channel)
                .setSmallIcon(R.drawable.ic_reminder).setContentTitle(context.getString(title)).setContentText(context.getString(body))
                .setContentIntent(content).setAutoCancel(true).build());
    }
}

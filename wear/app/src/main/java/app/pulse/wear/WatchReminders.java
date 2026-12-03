package app.pulse.wear;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import app.pulse.reminders.ReminderConfig;
import app.pulse.reminders.ReminderSchedule;
import java.time.DateTimeException;
import java.time.Instant;
import org.json.JSONException;
import org.json.JSONObject;

final class WatchReminders {
    static final String RING = "app.pulse.wear.RING_REMINDER";
    static final String OPEN = "app.pulse.wear.OPEN_REMINDERS";
    static final String PREFERENCES = "watch-reminders";
    private static final String WATER = "water";
    private static final String WALK = "walk";
    private static final int FLAGS = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
    private final Context context;
    private final SharedPreferences prefs;
    private final SharedPreferences pairing;
    private final AlarmManager alarms;
    private final NotificationManager notifications;

    WatchReminders(Context context) {
        this.context = context.getApplicationContext();
        prefs = this.context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE);
        pairing = this.context.getSharedPreferences(DeviceKey.PREFERENCES, Context.MODE_PRIVATE);
        alarms = this.context.getSystemService(AlarmManager.class);
        notifications = this.context.getSystemService(NotificationManager.class);
    }

    void createChannels() {
        notifications.createNotificationChannel(new NotificationChannel(WATER, "Drink water", NotificationManager.IMPORTANCE_DEFAULT));
        notifications.createNotificationChannel(new NotificationChannel(WALK, "Walk breaks", NotificationManager.IMPORTANCE_DEFAULT));
    }

    boolean enabled() { return prefs.getBoolean("enabled", false); }
    boolean needsPairing() { return prefs.getBoolean("needs-pairing", false); }
    boolean notificationsAllowed() { return notifications.areNotificationsEnabled(); }
    boolean exactAllowed() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms();
    }
    boolean syncEnabled() {
        return enabled() && !needsPairing() && pairing.getLong("device-expires", 0) > System.currentTimeMillis();
    }
    long next() { return prefs.getLong("scheduled", 0); }

    void refreshPermissions() {
        if (prefs.getBoolean("notifications-allowed", false) != notificationsAllowed()
                || prefs.getBoolean("exact-allowed", false) != exactAllowed()) reschedule();
    }

    ReminderConfig cached() {
        String raw = prefs.getString("config", null);
        if (raw == null) return null;
        try {
            return ReminderConfig.fromJson(new JSONObject(raw));
        } catch (JSONException | DateTimeException | IllegalArgumentException invalid) {
            return null;
        }
    }

    void setEnabled(boolean enabled) {
        prefs.edit().putBoolean("enabled", enabled).apply();
        if (!enabled) cancelNotifications();
        reschedule();
        ReminderSyncJob.update(context);
    }

    void clear() {
        prefs.edit().clear().apply();
        cancelNotifications();
        reschedule();
        ReminderSyncJob.update(context);
    }

    void requirePairing() {
        prefs.edit().putBoolean("needs-pairing", true).remove("config").apply();
        cancelNotifications();
        reschedule();
        ReminderSyncJob.update(context);
    }

    void save(JSONObject value) throws JSONException {
        ReminderConfig.fromJson(value);
        String raw = value.toString();
        if (raw.equals(prefs.getString("config", null))) return;
        prefs.edit().putString("config", raw).apply();
        reschedule();
    }

    void reschedule() {
        boolean exact = exactAllowed();
        var config = active();
        var slot = config == null ? null : config.schedule().nextAfter(Instant.now());
        long trigger = slot == null ? 0 : slot.time().toEpochMilli();
        if (trigger >= pairing.getLong("device-expires", 0)) trigger = 0;
        prefs.edit().putLong("scheduled", trigger)
                .putBoolean("notifications-allowed", notificationsAllowed())
                .putBoolean("exact-allowed", exact).apply();
        var intent = new Intent(context, ReminderReceiver.class).setAction(RING).putExtra("time", trigger);
        var pending = PendingIntent.getBroadcast(context, 0, intent, FLAGS);
        if (trigger == 0) {
            alarms.cancel(pending);
            pending.cancel();
            return;
        }
        if (exact) {
            try {
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pending);
                return;
            } catch (SecurityException revoked) {
                // Permission can change between the check and scheduling.
            }
        }
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pending);
    }

    void deliver(long trigger) {
        if (trigger <= 0 || trigger != next()) return;
        var config = active();
        if (config != null) {
            var due = config.schedule().dueAt(Instant.ofEpochMilli(trigger), Instant.now());
            if (due.contains(ReminderSchedule.Kind.WATER)) post(1, WATER, "Drink water", "Take a moment to hydrate.");
            if (due.contains(ReminderSchedule.Kind.WALK)) post(2, WALK, "Take a walk break", "Stand up and walk around for a few minutes.");
        }
        reschedule();
    }

    boolean test() {
        return post(3, WATER, "Pulse watch notification test", "Your watch can receive Pulse reminders.");
    }

    private ReminderConfig active() {
        return syncEnabled() && notificationsAllowed() ? cached() : null;
    }

    private void cancelNotifications() {
        notifications.cancel(1);
        notifications.cancel(2);
        notifications.cancel(3);
    }

    private boolean post(int id, String channel, String title, String body) {
        var settings = notifications.getNotificationChannel(channel);
        if (!notificationsAllowed() || settings == null || settings.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        var open = new Intent(context, MainActivity.class).setAction(OPEN)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        var content = PendingIntent.getActivity(context, 0, open, FLAGS);
        notifications.notify(id, new Notification.Builder(context, channel)
                .setSmallIcon(R.drawable.ic_reminder)
                .setContentTitle(title)
                .setContentText(body)
                .setContentIntent(content)
                .setLocalOnly(true)
                .setAutoCancel(true)
                .build());
        return true;
    }
}

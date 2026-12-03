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
import android.widget.Toast;
import app.pulse.reminders.ReminderConfig;
import app.pulse.reminders.ReminderSchedule;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.Duration;
import java.nio.charset.StandardCharsets;
import java.util.EnumMap;
import java.util.UUID;
import org.json.JSONException;
import org.json.JSONObject;

final class ReminderAlarms {
    static final String ACTION_RING = "app.pulse.reminders.RING";
    static final String ACTION_LOG = "app.pulse.reminders.LOG_WATER";
    static final String ACTION_SNOOZE = "app.pulse.reminders.SNOOZE";
    private static final long SNOOZE_MS = 10 * 60_000;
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
        prefs.edit().clear().apply();
        notifications.cancel(1);
        notifications.cancel(2);
        notifications.cancel(3);
        reschedule();
    }

    String owner() {
        var config = load();
        return config == null ? null : config.owner();
    }

    long nextReminder() {
        return prefs.getLong("scheduled", 0);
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
        var next = config == null ? null : config.schedule().nextAfter(Instant.now(), snoozes());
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
            Instant at = Instant.ofEpochMilli(trigger);
            Instant now = Instant.now();
            var due = config.schedule().dueAt(at, now);
            for (var entry : snoozes().entrySet()) {
                var kind = entry.getKey();
                Instant snoozed = entry.getValue();
                if (snoozed.isAfter(at) && config.schedule().canPrompt(kind, snoozed)) due.remove(kind);
                if (snoozed.equals(at)) {
                    prefs.edit().remove("snoozed:" + kind.name()).apply();
                    if (!now.isBefore(at) && Duration.between(at, now).toMinutes() < 15 && config.schedule().canPrompt(kind, now)) due.add(kind);
                }
            }
            if (due.contains(ReminderSchedule.Kind.WATER)) {
                notify(1, WATER_CHANNEL, R.string.water, R.string.water_body, config.owner(), trigger);
            }
            if (due.contains(ReminderSchedule.Kind.WALK)) {
                notify(2, WALK_CHANNEL, R.string.walk_title, R.string.walk_body, config.owner(), trigger);
            }
        }
        reschedule();
    }

    boolean sendTest() {
        var channel = notifications.getNotificationChannel(WATER_CHANNEL);
        if (!notificationsAllowed() || channel == null || channel.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        notify(3, WATER_CHANNEL, R.string.reminder_test_title, R.string.reminder_test_body, null, 0);
        return true;
    }

    private EnumMap<ReminderSchedule.Kind, Instant> snoozes() {
        var result = new EnumMap<ReminderSchedule.Kind, Instant>(ReminderSchedule.Kind.class);
        for (var kind : ReminderSchedule.Kind.values()) {
            long at = prefs.getLong("snoozed:" + kind.name(), 0);
            if (at > 0) result.put(kind, Instant.ofEpochMilli(at));
        }
        return result;
    }

    void performAction(Intent intent) {
        int id = intent.getIntExtra("notification", 0);
        if (id != 1 && id != 2) return;
        var config = load();
        long trigger = intent.getLongExtra("time", 0);
        if (config == null || !config.owner().equals(intent.getStringExtra("owner"))
                || trigger <= 0 || prefs.getLong("posted:" + id, 0) != trigger) return;
        long now = System.currentTimeMillis();
        if (ACTION_LOG.equals(intent.getAction()) && id == 1) {
            String key = UUID.nameUUIDFromBytes((config.owner() + ":water:" + trigger).getBytes(StandardCharsets.UTF_8)).toString();
            if (!new ReminderLogs(context).save(config.owner(), key, "water", now, now)) return;
            Toast.makeText(context, R.string.water_saved, Toast.LENGTH_SHORT).show();
        } else if (ACTION_SNOOZE.equals(intent.getAction())) {
            var kind = id == 1 ? ReminderSchedule.Kind.WATER : ReminderSchedule.Kind.WALK;
            prefs.edit().putLong("snoozed:" + kind.name(), now + SNOOZE_MS).apply();
            reschedule();
        } else return;
        prefs.edit().remove("posted:" + id).apply();
        notifications.cancel(id);
    }

    private PendingIntent action(String action, int id, String owner, long trigger) {
        var intent = new Intent(context, ReminderReceiver.class).setAction(action).putExtra("owner", owner)
                .putExtra("notification", id).putExtra("time", trigger);
        return PendingIntent.getBroadcast(context, id, intent, INTENT_FLAGS);
    }

    private void notify(int id, String channel, int title, int body, String owner, long trigger) {
        var openPulse = new Intent(context, MainActivity.class).setAction(MainActivity.ACTION_REMINDER)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        var content = PendingIntent.getActivity(context, 0, openPulse, INTENT_FLAGS);
        var notification = new Notification.Builder(context, channel)
                .setSmallIcon(R.drawable.ic_reminder).setContentTitle(context.getString(title)).setContentText(context.getString(body))
                .setContentIntent(content).setAutoCancel(true);
        if (owner != null) {
            prefs.edit().putLong("posted:" + id, trigger).apply();
            if (id == 1) {
                notification.addAction(new Notification.Action.Builder(null, context.getString(R.string.log_water), action(ACTION_LOG, id, owner, trigger)).build());
            } else {
                var walk = new Intent(context, ReminderWalkActivity.class).putExtra("owner", owner);
                notification.addAction(new Notification.Action.Builder(null, context.getString(R.string.start_walk),
                        PendingIntent.getActivity(context, id, walk, INTENT_FLAGS)).build());
            }
            notification.addAction(new Notification.Action.Builder(null, context.getString(R.string.snooze_reminder), action(ACTION_SNOOZE, id, owner, trigger)).build());
        }
        notifications.notify(id, notification.build());
    }
}

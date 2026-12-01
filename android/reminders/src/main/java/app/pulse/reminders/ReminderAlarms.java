package app.pulse.reminders;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;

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

    ReminderSchedule load() {
        return new ReminderSchedule(prefs.getInt("from", 9 * 60), prefs.getInt("until", 19 * 60),
                prefs.getInt("water", 0), prefs.getInt("walk", 0));
    }

    void save(ReminderSchedule schedule) {
        prefs.edit().putInt("from", schedule.fromMinute()).putInt("until", schedule.untilMinute())
                .putInt("water", schedule.waterInterval()).putInt("walk", schedule.walkInterval()).apply();
    }

    boolean notificationsAllowed() {
        return notifications.areNotificationsEnabled();
    }

    boolean exactAlarmsAllowed() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms();
    }

    ReminderSchedule.Slot reschedule() {
        var next = notificationsAllowed() ? load().nextAfter(Instant.now(), ZoneId.systemDefault()) : null;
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
        return next;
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
        Instant scheduled = Instant.ofEpochMilli(trigger);
        Instant now = Instant.now();
        ZoneId zone = ZoneId.systemDefault();
        ReminderSchedule schedule = load();
        var slot = schedule.nextAfter(scheduled.minusMillis(1), zone);
        if (slot != null && scheduled.equals(slot.time()) && !now.isBefore(scheduled) && schedule.activeAt(now, zone) && notificationsAllowed()) {
            long late = Duration.between(scheduled, now).toMinutes();
            if (slot.water() && late < Math.min(60, schedule.waterInterval())) {
                notify(1, WATER_CHANNEL, R.string.water, R.string.water_body);
            }
            if (slot.walk() && late < Math.min(60, schedule.walkInterval())) {
                notify(2, WALK_CHANNEL, R.string.walk_title, R.string.walk_body);
            }
        }
        reschedule();
    }

    static Intent openPulse() {
        return new Intent(Intent.ACTION_VIEW, Uri.parse("https://pulse-vp.netlify.app/today"));
    }

    private void notify(int id, String channel, int title, int body) {
        var content = PendingIntent.getActivity(context, 0, openPulse(), INTENT_FLAGS);
        notifications.notify(id, new Notification.Builder(context, channel)
                .setSmallIcon(R.drawable.ic_reminder).setContentTitle(context.getString(title)).setContentText(context.getString(body))
                .setContentIntent(content).setAutoCancel(true).build());
    }
}

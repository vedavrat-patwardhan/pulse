package app.pulse.mobile;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        var reminders = new ReminderAlarms(context);
        if (ReminderAlarms.ACTION_RING.equals(intent.getAction())) {
            reminders.deliver(intent.getLongExtra("time", 0));
        } else if (ReminderAlarms.ACTION_LOG.equals(intent.getAction()) || ReminderAlarms.ACTION_SNOOZE.equals(intent.getAction())) {
            reminders.performAction(intent);
        } else {
            reminders.reschedule();
        }
    }
}

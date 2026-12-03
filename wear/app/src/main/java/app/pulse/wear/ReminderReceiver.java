package app.pulse.wear;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class ReminderReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        var reminders = new WatchReminders(context);
        if (WatchReminders.RING.equals(intent.getAction())) {
            reminders.deliver(intent.getLongExtra("time", 0));
        } else {
            reminders.reschedule();
            ReminderSyncJob.update(context);
        }
    }
}

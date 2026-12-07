package app.pulse.reminders;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.net.Uri;
import android.widget.Toast;
import java.util.function.BooleanSupplier;

public final class ReminderAlerts {
    private static final String AUTHORITY_SUFFIX = ".reminder-tones";
    private static final long[] WATER_VIBRATION = {0, 300, 130, 300, 130, 500};
    private static final long[] WALK_VIBRATION = {0, 600, 200, 600};

    enum Tone {
        SIGNAL("signal", "Signal"),
        DOUBLE_CHIME("double_chime", "Double Chime"),
        BEACON("beacon", "Beacon"),
        TRIPLE_TAP("triple_tap", "Triple Tap"),
        RISE("rise", "Rise");

        final String id;
        final String label;

        Tone(String id, String label) {
            this.id = id;
            this.label = label;
        }

        static Tone find(String id) {
            for (Tone tone : values()) if (tone.id.equals(id)) return tone;
            return null;
        }
    }

    private final Context context;
    private final NotificationManager manager;

    public ReminderAlerts(Context context) {
        this.context = context.getApplicationContext();
        manager = context.getSystemService(NotificationManager.class);
    }

    private Tone selected(ReminderSchedule.Kind kind) {
        var prefs = context.getSharedPreferences("reminder-sounds", Context.MODE_PRIVATE);
        var saved = Tone.find(prefs.getString(kind.name(), ""));
        return saved != null ? saved : kind == ReminderSchedule.Kind.WATER ? Tone.DOUBLE_CHIME : Tone.BEACON;
    }

    private static String label(ReminderSchedule.Kind kind) {
        return kind == ReminderSchedule.Kind.WATER ? "Drink water" : "Walk breaks";
    }

    public NotificationChannel channel(ReminderSchedule.Kind kind) {
        var tone = selected(kind);
        // Android retains channel importance, sound and user overrides across app upgrades.
        String id = "pulse-alert-" + (kind == ReminderSchedule.Kind.WATER ? "water" : "walk") + "-" + tone.id;
        var existing = manager.getNotificationChannel(id);
        if (existing != null) return existing;
        var channel = new NotificationChannel(id, label(kind) + " · " + tone.label, NotificationManager.IMPORTANCE_HIGH);
        channel.setSound(Uri.parse("content://" + context.getPackageName() + AUTHORITY_SUFFIX + "/" + tone.id),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build());
        channel.setVibrationPattern(kind == ReminderSchedule.Kind.WATER ? WATER_VIBRATION : WALK_VIBRATION);
        channel.enableVibration(true);
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
        return manager.getNotificationChannel(id);
    }

    public void showPicker(Activity activity, ReminderSchedule.Kind kind, BooleanSupplier sendTest) {
        var tones = Tone.values();
        var names = new String[tones.length];
        for (int i = 0; i < tones.length; i++) names[i] = tones[i].label;
        new AlertDialog.Builder(activity)
                .setTitle(label(kind) + " sound")
                .setSingleChoiceItems(names, selected(kind).ordinal(), (dialog, which) ->
                        context.getSharedPreferences("reminder-sounds", Context.MODE_PRIVATE)
                                .edit().putString(kind.name(), tones[which].id).apply())
                .setPositiveButton("Done", null)
                .setNeutralButton("Send test", (dialog, which) -> {
                    if (!sendTest.getAsBoolean()) Toast.makeText(activity, "Allow Pulse notifications in Settings.", Toast.LENGTH_LONG).show();
                })
                .show();
    }
}

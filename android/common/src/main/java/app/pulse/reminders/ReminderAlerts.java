package app.pulse.reminders;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.net.Uri;
import android.widget.Toast;
import java.io.IOException;
import java.util.function.BooleanSupplier;

public final class ReminderAlerts {
    private static final String AUTHORITY_SUFFIX = ".reminder-tones";
    private static final long[] WATER_VIBRATION = {0, 300, 130, 300, 130, 500};
    private static final long[] WALK_VIBRATION = {0, 600, 200, 600};
    private static final AudioAttributes SOUND = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build();

    enum Tone {
        WATERDROP("waterdrop", "Waterdrop"),
        POSITIVE_CHIME("positive_chime", "Positive Chime"),
        SIGNAL("signal", "Signal"),
        DOUBLE_CHIME("double_chime", "Double Chime"),
        BEACON("beacon", "Beacon"),
        TRIPLE_TAP("triple_tap", "Triple Tap"),
        RISE("rise", "Rise"),
        BELL("bell", "Bright Bell"),
        PULSE("pulse", "Quick Pulse"),
        STEPS("steps", "Steps");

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

        String asset() { return "reminder_sounds/" + id + ".wav"; }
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
        return saved != null ? saved : suggested(kind);
    }

    private static Tone suggested(ReminderSchedule.Kind kind) {
        return kind == ReminderSchedule.Kind.WATER ? Tone.WATERDROP : Tone.POSITIVE_CHIME;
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
        channel.setSound(Uri.parse("content://" + context.getPackageName() + AUTHORITY_SUFFIX + "/" + tone.id), SOUND);
        channel.setVibrationPattern(kind == ReminderSchedule.Kind.WATER ? WATER_VIBRATION : WALK_VIBRATION);
        channel.enableVibration(true);
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
        return manager.getNotificationChannel(id);
    }

    public void showPicker(Activity activity, ReminderSchedule.Kind kind, BooleanSupplier sendTest) {
        var recommended = suggested(kind);
        var tones = Tone.values();
        tones[recommended.ordinal()] = tones[0];
        tones[0] = recommended;
        var names = new String[tones.length];
        int checked = 0;
        var selected = selected(kind);
        for (int i = 0; i < tones.length; i++) {
            names[i] = tones[i].label + (tones[i] == recommended ? " · Suggested" : "");
            if (tones[i] == selected) checked = i;
        }
        var preview = new TonePreview();
        var dialog = new AlertDialog.Builder(activity)
                .setTitle(label(kind) + " sound")
                .setSingleChoiceItems(names, checked, (picker, which) -> {
                    var tone = tones[which];
                    context.getSharedPreferences("reminder-sounds", Context.MODE_PRIVATE)
                            .edit().putString(kind.name(), tone.id).apply();
                    preview.play(activity, tone);
                })
                .setPositiveButton("Done", null)
                .setNeutralButton("Send test", (picker, which) -> {
                    preview.close();
                    if (!sendTest.getAsBoolean()) Toast.makeText(activity, "Allow Pulse notifications in Settings.", Toast.LENGTH_LONG).show();
                })
                .create();
        dialog.setOnDismissListener(ignored -> preview.close());
        dialog.show();
    }

    private static final class TonePreview {
        private MediaPlayer active;

        void play(Activity activity, Tone tone) {
            close();
            var player = new MediaPlayer();
            active = player;
            try (var file = activity.getAssets().openFd(tone.asset())) {
                player.setAudioAttributes(SOUND);
                player.setDataSource(file.getFileDescriptor(), file.getStartOffset(), file.getLength());
                player.setOnPreparedListener(ready -> { if (ready == active) ready.start(); });
                player.setOnCompletionListener(done -> { if (done == active) close(); });
                player.setOnErrorListener((failed, code, extra) -> {
                    if (failed == active) unavailable(activity);
                    return true;
                });
                player.prepareAsync();
            } catch (IOException | IllegalArgumentException | IllegalStateException unavailable) {
                unavailable(activity);
            }
        }

        private void unavailable(Activity activity) {
            close();
            Toast.makeText(activity, "Couldn’t play this sound.", Toast.LENGTH_SHORT).show();
        }

        void close() {
            if (active != null) active.release();
            active = null;
        }
    }
}

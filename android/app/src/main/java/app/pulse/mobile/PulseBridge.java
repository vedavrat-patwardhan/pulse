package app.pulse.mobile;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.speech.tts.TextToSpeech;
import android.webkit.WebView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import app.pulse.reminders.ReminderSchedule.Kind;
import java.time.DateTimeException;
import java.util.Collections;
import java.util.Locale;
import org.json.JSONException;
import org.json.JSONObject;

final class PulseBridge {
    private static final int REQUEST_NOTIFICATIONS = 11;
    private static final int REQUEST_VOICE = 12;
    private final MainActivity activity;
    private final ReminderAlarms alarms;
    private final ReminderLogs logs;
    private Reply notificationReply;
    private Reply voiceReply;
    private Runnable healthResult;
    private TextToSpeech coachVoice;
    private boolean speechReady;

    private record Reply(int id, JavaScriptReplyProxy proxy) {
        void send(Object value) {
            try {
                proxy.postMessage(new JSONObject().put("id", id).put("value", value).toString());
            } catch (JSONException | IllegalStateException ignored) {
                // The page can navigate before a permission or speech result arrives.
            }
        }
    }

    PulseBridge(MainActivity activity, WebView web, ReminderAlarms alarms) {
        this.activity = activity;
        this.alarms = alarms;
        logs = new ReminderLogs(activity);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "PulseAndroid", Collections.singleton(MainActivity.ORIGIN),
                    (view, message, origin, mainFrame, proxy) -> {
                        if (mainFrame && MainActivity.isPulseOrigin(origin)) receive(message.getData(), proxy);
                    });
        }
    }

    private void receive(String raw, JavaScriptReplyProxy proxy) {
        if (raw == null || raw.length() > 160 * 1024) return;
        try {
            JSONObject request = new JSONObject(raw);
            Reply reply = new Reply(request.getInt("id"), proxy);
            switch (request.getString("command")) {
                case "healthConnect" -> {
                    if (Build.VERSION.SDK_INT < 34) { reply.send(new JSONObject().put("available", false)); return; }
                    HealthSync sync = new HealthSync(activity, request.getJSONObject("value"), reply::send);
                    if (sync.requested()) {
                        if (healthResult != null) { reply.send(JSONObject.NULL); return; }
                        healthResult = sync::connected;
                        sync.request(() -> healthResult = null);
                    } else sync.run();
                }
                case "widgetSnapshot" -> {
                    var value = request.getJSONObject("value");
                    int status = value.getInt("status");
                    TimelineWidget.accept(activity, value.getInt("generation"),
                            status == 200 || status == 401 || status == 403 ? status : 0,
                            value.optJSONObject("snapshot"), value.getLong("started"));
                }
                case "reminderStatus" -> reply.send(status());
                case "testReminder" -> reply.send(alarms.sendTest(Kind.WATER));
                case "reminderSounds" -> {
                    new AlertDialog.Builder(activity).setTitle("Reminder sounds")
                            .setItems(new String[]{"Drink water", "Walk breaks"}, (dialog, which) -> {
                                var kind = which == 0 ? Kind.WATER : Kind.WALK;
                                alarms.alerts.showPicker(activity, kind, () -> alarms.sendTest(kind));
                            }).setNegativeButton("Cancel", null).show();
                    reply.send(true);
                }
                case "pendingReminderLogs" -> reply.send(logs.pending(request.getString("value")));
                case "acknowledgeReminderLogs" -> {
                    var value = request.getJSONObject("value");
                    logs.acknowledge(value.getString("owner"), value.getJSONArray("ids"));
                    reply.send(true);
                }
                case "syncReminders" -> {
                    alarms.save(request.getJSONObject("value"));
                    reply.send(status());
                }
                case "allowNotifications" -> allowNotifications(reply);
                case "notificationSettings" -> {
                    openNotificationSettings();
                    reply.send(status());
                }
                case "allowExact" -> {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarms.exactAlarmsAllowed()) {
                        activity.startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, packageUri()));
                    }
                    reply.send(status());
                }
                case "prepareCoachVoice" -> prepareCoachVoice(reply);
                case "speakCoachVoice" -> {
                    String text = request.optString("value", "").trim();
                    boolean spoken = speechReady && !text.isEmpty() && text.length() <= 300
                            && coachVoice.speak(text, TextToSpeech.QUEUE_FLUSH, null, "pulse-workout-cue") == TextToSpeech.SUCCESS;
                    reply.send(spoken);
                }
                case "stopCoachVoice" -> { stopCoachVoice(); reply.send(true); }
                case "voiceTyping" -> openVoice(reply, request.optString("value"));
                default -> reply.send(JSONObject.NULL);
            }
        } catch (JSONException | IllegalArgumentException | DateTimeException | ActivityNotFoundException ignored) {
            // Native commands and settings must conform to the Pulse protocol.
        }
    }

    private JSONObject status() throws JSONException {
        return new JSONObject().put("notifications", alarms.notificationsAllowed())
                .put("exact", alarms.exactAlarmsAllowed()).put("configured", alarms.configured())
                .put("actions", true).put("sounds", true).put("nextReminder", alarms.nextReminder());
    }

    private Uri packageUri() {
        return Uri.fromParts("package", activity.getPackageName(), null);
    }

    private void openNotificationSettings() {
        activity.startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, activity.getPackageName()));
    }

    private void allowNotifications(Reply reply) throws JSONException {
        if (alarms.notificationsAllowed()) {
            reply.send(status());
            return;
        }
        var settings = activity.getPreferences(Activity.MODE_PRIVATE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                (!settings.getBoolean("askedForNotifications", false) || activity.shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) {
            settings.edit().putBoolean("askedForNotifications", true).apply();
            notificationReply = reply;
            activity.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_NOTIFICATIONS);
        } else {
            openNotificationSettings();
            reply.send(status());
        }
    }

    void permissionResult(int code) {
        if (code == 18 && healthResult != null) {
            Runnable done = healthResult;
            healthResult = null;
            done.run();
            return;
        }
        if (code != REQUEST_NOTIFICATIONS || notificationReply == null) return;
        alarms.reschedule();
        try {
            notificationReply.send(status());
        } catch (JSONException ignored) {
            // The status values are booleans.
        }
        notificationReply = null;
    }

    private void prepareCoachVoice(Reply reply) {
        if (coachVoice != null) {
            reply.send(speechReady);
            return;
        }
        coachVoice = new TextToSpeech(activity, result -> activity.runOnUiThread(() -> {
            if (coachVoice == null) return;
            speechReady = result == TextToSpeech.SUCCESS
                    && coachVoice.setLanguage(Locale.ENGLISH) >= TextToSpeech.LANG_AVAILABLE;
            if (speechReady) coachVoice.setSpeechRate(1.15f);
            else {
                coachVoice.shutdown();
                coachVoice = null;
            }
            reply.send(speechReady);
        }));
    }

    void stopCoachVoice() {
        if (coachVoice != null) coachVoice.stop();
    }

    void closeCoachVoice() {
        if (coachVoice != null) coachVoice.shutdown();
        coachVoice = null;
        speechReady = false;
    }

    private void openVoice(Reply reply, String language) {
        if (voiceReply != null) {
            reply.send(JSONObject.NULL);
            return;
        }
        try {
            var intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.forLanguageTag(language).toLanguageTag())
                    .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            activity.startActivityForResult(intent, REQUEST_VOICE);
            voiceReply = reply;
        } catch (ActivityNotFoundException unavailable) {
            reply.send(Boolean.FALSE);
        }
    }

    void activityResult(int code, int result, Intent data) {
        if (code != REQUEST_VOICE || voiceReply == null) return;
        var transcripts = result == Activity.RESULT_OK && data != null
                ? data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
        voiceReply.send(transcripts == null || transcripts.isEmpty() ? JSONObject.NULL : transcripts.get(0));
        voiceReply = null;
    }
}

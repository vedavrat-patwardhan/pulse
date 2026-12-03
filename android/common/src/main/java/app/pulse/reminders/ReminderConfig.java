package app.pulse.reminders;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public record ReminderConfig(String owner, ReminderSchedule schedule) {
    public static ReminderConfig fromJson(JSONObject json) throws JSONException {
        String owner = UUID.fromString(json.getString("owner")).toString();
        var zone = ZoneId.of(json.getString("zone"));
        var rules = new ArrayList<ReminderSchedule.Rule>();
        JSONArray entries = json.getJSONArray("rules");
        for (int i = 0; i < entries.length(); i++) {
            JSONObject row = entries.getJSONObject(i);
            int from = bounded(row, "from", 0, 1439);
            int until = bounded(row, "until", from, 1439);
            var kind = switch (row.getString("kind")) {
                case "water" -> ReminderSchedule.Kind.WATER;
                case "walk" -> ReminderSchedule.Kind.WALK;
                default -> throw new JSONException("Unknown reminder kind");
            };
            rules.add(new ReminderSchedule.Rule(kind, from, until, bounded(row, "every", 15, 1440),
                    bounded(row, "days", 1, 127), row.getBoolean("respectQuietHours"),
                    Instant.ofEpochMilli(row.getLong("snoozedUntil"))));
        }

        JSONObject hours = json.optJSONObject("quiet");
        var quiet = hours != null && hours.getBoolean("enabled")
                ? new ReminderSchedule.QuietHours(bounded(hours, "startMinute", 0, 1439), bounded(hours, "endMinute", 0, 1439))
                : null;
        var vacations = new ArrayList<ReminderSchedule.Vacation>();
        JSONArray trips = json.getJSONArray("vacations");
        for (int i = 0; i < trips.length(); i++) {
            JSONObject row = trips.getJSONObject(i);
            vacations.add(new ReminderSchedule.Vacation(LocalDate.parse(row.getString("startDate")), LocalDate.parse(row.getString("endDate"))));
        }
        return new ReminderConfig(owner, new ReminderSchedule(zone, rules, quiet, vacations));
    }

    private static int bounded(JSONObject row, String key, int min, int max) throws JSONException {
        int value = row.getInt(key);
        if (value < min || value > max) throw new JSONException("Invalid reminder " + key);
        return value;
    }
}

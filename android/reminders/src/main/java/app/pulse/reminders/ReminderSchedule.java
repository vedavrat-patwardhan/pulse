package app.pulse.reminders;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;

record ReminderSchedule(int fromMinute, int untilMinute, int waterInterval, int walkInterval) {
    private static final int DAY_MINUTES = 24 * 60;

    record Slot(Instant time, boolean water, boolean walk) {}

    Slot nextAfter(Instant now, ZoneId zone) {
        Instant water = nextTime(now, zone, waterInterval);
        Instant walk = nextTime(now, zone, walkInterval);
        if (water == null && walk == null) return null;
        Instant time = water == null || (walk != null && walk.isBefore(water)) ? walk : water;
        return new Slot(time, time.equals(water), time.equals(walk));
    }

    boolean activeAt(Instant time, ZoneId zone) {
        var local = time.atZone(zone);
        int minute = local.getHour() * 60 + local.getMinute();
        return Math.floorMod(minute - fromMinute, DAY_MINUTES) < windowLength();
    }

    private Instant nextTime(Instant now, ZoneId zone, int interval) {
        if (interval <= 0 || windowLength() == 0) return null;
        LocalDate today = LocalDateTime.ofInstant(now, zone).toLocalDate();
        int firstDay = untilMinute < fromMinute ? -1 : 0;
        for (int day = firstDay; day <= 2; day++) {
            LocalDateTime start = today.plusDays(day).atStartOfDay().plusMinutes(fromMinute);
            for (int offset = 0; offset < windowLength(); offset += interval) {
                LocalDateTime slot = start.plusMinutes(offset);
                List<ZoneOffset> offsets = zone.getRules().getValidOffsets(slot);
                if (offsets.isEmpty()) continue;
                // Use the first occurrence of a repeated local time and skip nonexistent times.
                Instant time = slot.toInstant(offsets.get(0));
                if (time.isAfter(now)) return time;
            }
        }
        return null;
    }

    private int windowLength() {
        return Math.floorMod(untilMinute - fromMinute, DAY_MINUTES);
    }
}

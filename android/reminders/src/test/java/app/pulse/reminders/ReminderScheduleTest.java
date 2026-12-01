package app.pulse.reminders;

import static org.junit.Assert.*;

import java.time.Instant;
import java.time.ZoneId;
import org.junit.Test;

public final class ReminderScheduleTest {
    private static final ZoneId UTC = ZoneId.of("UTC");
    private static final ZoneId NEW_YORK = ZoneId.of("America/New_York");

    @Test
    public void mergesKindsAtTheSameTimeAndKeepsSeparateIntervals() {
        var schedule = new ReminderSchedule(540, 1140, 120, 60);
        assertEquals(new ReminderSchedule.Slot(instant("2026-12-01T09:00:00Z"), true, true),
                schedule.nextAfter(instant("2026-12-01T08:59:59Z"), UTC));
        assertEquals(new ReminderSchedule.Slot(instant("2026-12-01T10:00:00Z"), false, true),
                schedule.nextAfter(instant("2026-12-01T09:00:00Z"), UTC));
    }

    @Test
    public void endsAtQuietHoursAndResumesTheNextDay() {
        var schedule = new ReminderSchedule(540, 1140, 120, 60);
        assertFalse(schedule.activeAt(instant("2026-12-01T19:00:00Z"), UTC));
        assertEquals(instant("2026-12-02T09:00:00Z"), schedule.nextAfter(instant("2026-12-01T18:01:00Z"), UTC).time());
        assertNull(new ReminderSchedule(540, 1140, 0, 0).nextAfter(instant("2026-12-01T09:00:00Z"), UTC));
        assertNull(new ReminderSchedule(540, 540, 60, 60).nextAfter(instant("2026-12-01T09:00:00Z"), UTC));
    }

    @Test
    public void intervalContinuesThroughMidnightWhenHoursCrossMidnight() {
        var schedule = new ReminderSchedule(23 * 60 + 20, 2 * 60, 45, 0);
        assertTrue(schedule.activeAt(instant("2026-12-02T00:00:00Z"), UTC));
        assertEquals(instant("2026-12-02T00:05:00Z"), schedule.nextAfter(instant("2026-12-02T00:00:00Z"), UTC).time());
        assertEquals(instant("2026-12-02T23:20:00Z"), schedule.nextAfter(instant("2026-12-02T02:00:00Z"), UTC).time());
    }

    @Test
    public void skipsNonexistentAndRepeatedTimesAtDaylightSavingChanges() {
        var schedule = new ReminderSchedule(30, 4 * 60, 60, 0);
        assertEquals(instant("2026-03-08T07:30:00Z"), schedule.nextAfter(instant("2026-03-08T06:30:00Z"), NEW_YORK).time());
        assertEquals(instant("2026-11-01T07:30:00Z"), schedule.nextAfter(instant("2026-11-01T05:30:00Z"), NEW_YORK).time());
    }

    private static Instant instant(String value) {
        return Instant.parse(value);
    }
}

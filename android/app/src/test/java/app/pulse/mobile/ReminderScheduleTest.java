package app.pulse.mobile;

import static org.junit.Assert.*;

import app.pulse.reminders.ReminderSchedule;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import org.junit.Test;

public final class ReminderScheduleTest {
    private static final ZoneId UTC = ZoneId.of("UTC");
    private static final ReminderSchedule.Kind WATER = ReminderSchedule.Kind.WATER;
    private static final ReminderSchedule.Kind WALK = ReminderSchedule.Kind.WALK;
    private static final int ALL_DAYS = 127;
    private static final int WEEKDAYS = 62;

    @Test
    public void usesIndependentIntervalsWindowsAndWeekdays() {
        var schedule = new ReminderSchedule(UTC, List.of(
                rule(WATER, 540, 1140, 120, ALL_DAYS),
                rule(WALK, 600, 1050, 60, WEEKDAYS)), null, List.of());
        assertEquals(new ReminderSchedule.Slot(at("2026-12-04T10:00:00Z"), EnumSet.of(WALK)),
                schedule.nextAfter(at("2026-12-04T09:00:00Z")));
        assertEquals(new ReminderSchedule.Slot(at("2026-12-04T11:00:00Z"), EnumSet.of(WATER, WALK)),
                schedule.nextAfter(at("2026-12-04T10:00:00Z")));
        assertEquals(new ReminderSchedule.Slot(at("2026-12-05T11:00:00Z"), EnumSet.of(WATER)),
                schedule.nextAfter(at("2026-12-05T09:00:00Z")));
    }

    @Test
    public void usesAccountTimeZoneAndRespectsQuietHoursAcrossMidnight() {
        var schedule = new ReminderSchedule(ZoneId.of("Asia/Kolkata"), List.of(
                rule(WATER, 360, 1140, 60, ALL_DAYS),
                rule(WALK, 22 * 60, 22 * 60, 1440, ALL_DAYS)),
                new ReminderSchedule.QuietHours(22 * 60, 390), List.of());
        assertEquals(at("2026-12-01T01:30:00Z"), schedule.nextAfter(at("2026-12-01T00:29:00Z")).time());
        assertEquals(at("2026-12-02T01:30:00Z"), schedule.nextAfter(at("2026-12-01T14:00:00Z")).time());
    }

    @Test
    public void skipsVacationsAndResumesAtThePauseBoundary() {
        var rule = new ReminderSchedule.Rule(WATER, 540, 660, 60, ALL_DAYS, true, at("2026-12-03T10:00:00Z"));
        var schedule = new ReminderSchedule(UTC, List.of(rule), null, List.of(
                new ReminderSchedule.Vacation(LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-02"))));
        assertEquals(at("2026-12-03T10:00:00Z"), schedule.nextAfter(at("2026-12-01T08:59:00Z")).time());
    }

    @Test
    public void skipsNonexistentAndRepeatedTimesAtDaylightSavingChanges() {
        var schedule = new ReminderSchedule(ZoneId.of("America/New_York"),
                List.of(rule(WATER, 30, 240, 60, ALL_DAYS)), null, List.of());
        assertEquals(at("2026-03-08T07:30:00Z"), schedule.nextAfter(at("2026-03-08T06:30:00Z")).time());
        assertEquals(at("2026-11-01T07:30:00Z"), schedule.nextAfter(at("2026-11-01T05:30:00Z")).time());
    }

    @Test
    public void ignoresDelayedAlarmsOutsideTheirWindowAndClearSchedules() {
        var schedule = new ReminderSchedule(UTC, List.of(rule(WATER, 540, 630, 30, ALL_DAYS)), null, List.of());
        assertEquals(EnumSet.of(WATER), schedule.dueAt(at("2026-12-01T10:00:00Z"), at("2026-12-01T10:01:00Z")));
        assertTrue(schedule.dueAt(at("2026-12-01T10:30:00Z"), at("2026-12-01T10:31:00Z")).isEmpty());
        assertNull(new ReminderSchedule(UTC, List.of(), null, List.of()).nextAfter(at("2026-12-01T00:00:00Z")));
    }

    @Test
    public void snoozeDelaysOnlyItsOwnReminderAndRespectsQuietHours() {
        var schedule = new ReminderSchedule(UTC, List.of(
                rule(WATER, 540, 1140, 60, ALL_DAYS),
                rule(WALK, 607, 1050, 60, ALL_DAYS)),
                new ReminderSchedule.QuietHours(1110, 390), List.of());
        var snoozed = Map.of(WATER, at("2026-12-04T10:10:00Z"));
        assertEquals(new ReminderSchedule.Slot(at("2026-12-04T10:07:00Z"), EnumSet.of(WALK)),
                schedule.nextAfter(at("2026-12-04T09:59:00Z"), snoozed));
        assertEquals(new ReminderSchedule.Slot(at("2026-12-04T10:10:00Z"), EnumSet.of(WATER)),
                schedule.nextAfter(at("2026-12-04T10:07:00Z"), snoozed));
        assertEquals(new ReminderSchedule.Slot(at("2026-12-05T09:00:00Z"), EnumSet.of(WATER)),
                schedule.nextAfter(at("2026-12-04T18:25:00Z"), Map.of(WATER, at("2026-12-04T18:35:00Z"))));
    }

    private static ReminderSchedule.Rule rule(ReminderSchedule.Kind kind, int from, int until, int every, int days) {
        return new ReminderSchedule.Rule(kind, from, until, every, days, true, Instant.EPOCH);
    }

    private static Instant at(String value) {
        return Instant.parse(value);
    }
}

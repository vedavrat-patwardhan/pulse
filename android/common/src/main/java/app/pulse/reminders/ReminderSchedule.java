package app.pulse.reminders;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.EnumSet;
import java.util.Collections;
import java.util.List;
import java.util.Map;

public record ReminderSchedule(ZoneId zone, List<Rule> rules, QuietHours quiet, List<Vacation> vacations) {
    public enum Kind { WATER, WALK }

    public record Slot(Instant time, EnumSet<Kind> kinds) {}
    public record Rule(Kind kind, int from, int until, int every, int days, boolean respectQuietHours, Instant snoozedUntil) {}
    public record Vacation(LocalDate start, LocalDate end) {
        boolean includes(LocalDate date) { return !date.isBefore(start) && !date.isAfter(end); }
    }
    public record QuietHours(int start, int end) {
        boolean contains(int minute) {
            if (start == end) return false;
            return start < end ? minute >= start && minute < end : minute >= start || minute < end;
        }
    }

    public Slot nextAfter(Instant now) {
        return nextAfter(now, Collections.emptyMap());
    }

    public Slot nextAfter(Instant now, Map<Kind, Instant> snoozes) {
        Instant earliest = null;
        var kinds = EnumSet.noneOf(Kind.class);
        for (Rule rule : rules) {
            Instant snoozed = snoozes.get(rule.kind());
            Instant time = snoozed != null && snoozed.isAfter(now) && canPrompt(rule, snoozed)
                    ? snoozed : nextTime(rule, now);
            if (time == null) continue;
            if (earliest == null || time.isBefore(earliest)) {
                earliest = time;
                kinds.clear();
            }
            if (time.equals(earliest)) kinds.add(rule.kind());
        }
        return earliest == null ? null : new Slot(earliest, kinds);
    }

    public boolean canPrompt(Kind kind, Instant at) {
        return rules.stream().anyMatch(rule -> rule.kind() == kind && canPrompt(rule, at));
    }

    private boolean canPrompt(Rule rule, Instant at) {
        var local = at.atZone(zone);
        int day = local.getDayOfWeek().getValue() % 7;
        return !at.isBefore(rule.snoozedUntil()) && vacationOn(local.toLocalDate()) == null
                && (rule.days() & (1 << day)) != 0 && !quietAt(rule, local.getHour() * 60 + local.getMinute());
    }

    public EnumSet<Kind> dueAt(Instant scheduled, Instant now) {
        var due = EnumSet.noneOf(Kind.class);
        if (now.isBefore(scheduled)) return due;
        var slot = scheduled.atZone(zone);
        var local = now.atZone(zone);
        if (!slot.toLocalDate().equals(local.toLocalDate()) || vacationOn(local.toLocalDate()) != null) return due;
        int currentMinute = local.getHour() * 60 + local.getMinute();
        long late = Duration.between(scheduled, now).toMinutes();
        for (Rule rule : rules) {
            if (scheduled.equals(nextTime(rule, scheduled.minusMillis(1)))
                    && late < Math.min(60, rule.every())
                    && (rule.from() == rule.until() || currentMinute <= rule.until())
                    && !quietAt(rule, currentMinute)) {
                due.add(rule.kind());
            }
        }
        return due;
    }

    private Instant nextTime(Rule rule, Instant now) {
        Instant after = rule.snoozedUntil().isAfter(now) ? rule.snoozedUntil().minusMillis(1) : now;
        LocalDate date = after.atZone(zone).toLocalDate();
        for (int daysChecked = 0; daysChecked < 15; date = date.plusDays(1)) {
            Vacation vacation = vacationOn(date);
            if (vacation != null) {
                date = vacation.end();
                continue;
            }
            daysChecked++;
            if ((rule.days() & (1 << (date.getDayOfWeek().getValue() % 7))) == 0) continue;
            for (int minute = rule.from(); minute <= rule.until(); minute += rule.every()) {
                if (quietAt(rule, minute)) continue;
                LocalDateTime local = date.atStartOfDay().plusMinutes(minute);
                List<ZoneOffset> offsets = zone.getRules().getValidOffsets(local);
                if (offsets.isEmpty()) continue;
                // Use the first occurrence of a repeated time and skip nonexistent local times.
                Instant time = local.toInstant(offsets.get(0));
                if (time.isAfter(after)) return time;
            }
        }
        return null;
    }

    private Vacation vacationOn(LocalDate date) {
        for (Vacation vacation : vacations) {
            if (vacation.includes(date)) return vacation;
        }
        return null;
    }

    private boolean quietAt(Rule rule, int minute) {
        return rule.respectQuietHours() && quiet != null && quiet.contains(minute);
    }
}

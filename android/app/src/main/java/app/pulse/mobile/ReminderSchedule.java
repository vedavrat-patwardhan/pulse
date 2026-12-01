package app.pulse.mobile;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.EnumSet;
import java.util.List;

record ReminderSchedule(ZoneId zone, List<Rule> rules, QuietHours quiet, List<Vacation> vacations) {
    enum Kind { WATER, WALK }

    record Slot(Instant time, EnumSet<Kind> kinds) {}
    record Rule(Kind kind, int from, int until, int every, int days, boolean respectQuietHours, Instant snoozedUntil) {}
    record Vacation(LocalDate start, LocalDate end) {
        boolean includes(LocalDate date) { return !date.isBefore(start) && !date.isAfter(end); }
    }
    record QuietHours(int start, int end) {
        boolean contains(int minute) {
            if (start == end) return false;
            return start < end ? minute >= start && minute < end : minute >= start || minute < end;
        }
    }

    Slot nextAfter(Instant now) {
        Instant earliest = null;
        var kinds = EnumSet.noneOf(Kind.class);
        for (Rule rule : rules) {
            Instant time = nextTime(rule, now);
            if (time == null) continue;
            if (earliest == null || time.isBefore(earliest)) {
                earliest = time;
                kinds.clear();
            }
            if (time.equals(earliest)) kinds.add(rule.kind());
        }
        return earliest == null ? null : new Slot(earliest, kinds);
    }

    EnumSet<Kind> dueAt(Instant scheduled, Instant now) {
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

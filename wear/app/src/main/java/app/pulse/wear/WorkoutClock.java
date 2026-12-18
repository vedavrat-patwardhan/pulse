package app.pulse.wear;

import java.util.List;

/** Runs from elapsed realtime so a delayed display update never makes the current interval drift. */
final class WorkoutClock {
    private final List<Workouts.Step> steps;
    private int index;
    boolean waitForTap;
    int extraSec;
    private long workedMs;
    private long segmentMs;
    private long startedMs;

    WorkoutClock(List<Workouts.Step> steps) {
        this(steps, 0, 0, 0, -1);
    }

    WorkoutClock(List<Workouts.Step> steps, int index, long workedMs, long segmentMs, long startedMs) {
        this.steps = steps;
        this.index = index;
        this.workedMs = workedMs;
        this.segmentMs = segmentMs;
        this.startedMs = startedMs;
    }

    Workouts.Step current() { return finished() ? null : steps.get(index); }
    int index() { return index; }
    int count() { return steps.size(); }
    boolean finished() { return index >= steps.size(); }
    boolean running() { return startedMs >= 0; }
    long workedMs() { return workedMs; }
    long segmentMs() { return segmentMs; }
    long startedMs() { return startedMs; }

    void resume(long now) {
        if (!running() && !finished()) startedMs = now;
    }

    void pause(long now) {
        if (!running()) return;
        segmentMs = elapsed(now);
        startedMs = -1;
    }

    long timeLeft(long now) {
        Workouts.Step step = current();
        return step == null ? 0 : Math.max(0, (step.seconds() + extraSec) * 1000L - elapsed(now));
    }

    boolean tick(long now) {
        if (!due(now)) return false;
        next(now);
        return true;
    }

    boolean due(long now) {
        Workouts.Step step = current();
        return !waitForTap && running() && step != null && step.seconds() > 0 && timeLeft(now) == 0;
    }

    void next(long now) {
        Workouts.Step step = current();
        if (step == null) return;
        long spent = elapsed(now);
        workedMs += step.seconds() == 0 || waitForTap ? spent : Math.min(spent, (step.seconds() + extraSec) * 1000L);
        extraSec = 0;
        waitForTap = false;
        index++;
        segmentMs = 0;
        startedMs = !finished() ? now : -1;
    }

    void restart(long now) {
        segmentMs = 0;
        extraSec = 0;
        if (!finished()) startedMs = now;
    }

    long elapsed(long now) {
        return segmentMs + (running() ? Math.max(0, now - startedMs) : 0);
    }
}

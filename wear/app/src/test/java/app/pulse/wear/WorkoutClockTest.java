package app.pulse.wear;

import org.junit.Test;
import java.util.List;
import static org.junit.Assert.*;

public class WorkoutClockTest {
    @Test public void timedWorkAndRestAdvanceWhileRepStepsWait() {
        var clock = new WorkoutClock(List.of(
            Workouts.Step.timed("Walk", 3), Workouts.Step.rest(2), Workouts.Step.reps("Push-ups", 4)
        ));
        clock.resume(1_000);
        assertEquals(3_000, clock.timeLeft(1_000));
        assertTrue(clock.tick(4_000));
        assertTrue(clock.current().rest());
        assertTrue(clock.tick(6_000));
        assertEquals(4, clock.current().reps());
        assertFalse(clock.tick(35_000));
        clock.next(35_000);
        assertTrue(clock.finished());
        assertEquals(34_000, clock.workedMs());
    }

    @Test public void pauseAndRestorePreserveTheRemainingTime() {
        var steps = Workouts.quick(1).steps();
        var clock = new WorkoutClock(steps);
        clock.resume(1_000);
        clock.pause(11_000);
        var restored = new WorkoutClock(steps, clock.index(), clock.workedMs(), clock.segmentMs(), clock.startedMs());
        assertFalse(restored.tick(100_000));
        assertEquals(50_000, restored.timeLeft(100_000));
        restored.resume(100_000);
        assertTrue(restored.tick(150_000));
        assertEquals(60_000, restored.workedMs());
    }

    @Test public void manualRestAccumulatesTimeAndWaitsForTap() {
        var clock = new WorkoutClock(List.of(Workouts.Step.rest(30), Workouts.Step.reps("Press", 8)));
        clock.waitForTap = true;
        clock.resume(1000);
        assertFalse(clock.tick(131000));
        clock.next(131000);
        assertEquals(130000, clock.workedMs());
        assertFalse(clock.waitForTap);
        assertEquals("Press", clock.current().name());
    }

    @Test public void extraTimeAndRestartOnlyAffectThisInterval() {
        var clock = new WorkoutClock(List.of(Workouts.Step.rest(30), Workouts.Step.timed("Walk", 60)));
        clock.resume(1000);
        clock.extraSec += 30;
        assertFalse(clock.tick(31000));
        assertTrue(clock.tick(61000));
        assertEquals(0, clock.extraSec);
        clock.restart(71000);
        assertEquals(60000, clock.timeLeft(71000));
        assertEquals(60000, clock.workedMs());
    }

    @Test public void fixedRestReplacesBreaksAndNeverTrailsTheLastSet() {
        var gym = Workouts.find("gym", 5);
        var fixed = gym.withBreaks("fixed", 45);
        assertEquals(7, fixed.steps().size());
        for (int i = 0; i < 7; i++) {
            var step = fixed.steps().get(i);
            assertEquals(i % 2 == 1, step.rest());
            if (step.rest()) assertEquals(45, step.seconds());
        }
        assertSame(gym, gym.withBreaks("plan", 60));
    }
}

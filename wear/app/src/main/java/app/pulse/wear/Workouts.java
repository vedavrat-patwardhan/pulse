package app.pulse.wear;

import java.util.List;

final class Workouts {
    record Step(String name, int seconds, int reps, boolean rest, String exerciseId, String cue, int inSec, int outSec, double kg) {
        Step(String name, int seconds, int reps, boolean rest, String exerciseId, String cue, int inSec, int outSec) {
            this(name, seconds, reps, rest, exerciseId, cue, inSec, outSec, -1);
        }
        Step(String name, int seconds, int reps, boolean rest) { this(name, seconds, reps, rest, "", "", 0, 0); }
        static Step timed(String name, int seconds) { return new Step(name, seconds, 0, false); }
        static Step reps(String name, int reps) { return new Step(name, 0, reps, false); }
        static Step rest(int seconds) { return new Step("Rest", seconds, 0, true); }
    }

    record Workout(String id, String title, String caption, List<Step> steps, String kind, String activityId, int activityVersion) {
        Workout(String id, String title, String caption, List<Step> steps) {
            this(id, title, caption, steps, switch (id) {
                case "breathing" -> "breathwork";
                case "run" -> "run";
                case "walk", "quick" -> "mobility";
                default -> "gym";
            }, "", 0);
        }

        Workout withBreaks(String mode, int seconds) {
            if (mode.equals("plan")) return this;
            var list = new java.util.ArrayList<Step>();
            for (var step : steps) {
                if (step.rest) continue;
                if (!list.isEmpty()) list.add(Step.rest(seconds));
                list.add(step);
            }
            return new Workout(id, title, caption, List.copyOf(list), kind, activityId, activityVersion);
        }
    }

    private Workouts() {}

    static final List<Workout> PRESETS = List.of(
        new Workout("breathing", "Pranayam", "15 min", List.of(Step.timed("Pranayam", 900))),
        new Workout("walk", "Easy walk", "15 min", List.of(Step.timed("Easy walk", 900))),
        new Workout("run", "Easy run", "20 min", List.of(Step.timed("Easy run", 1200))),
        new Workout("gym", "Light gym", "Timed + reps", List.of(
            Step.timed("Warm-up", 120), Step.reps("Bodyweight squats", 8), Step.rest(30),
            Step.reps("Incline push-ups", 6), Step.rest(30), Step.timed("Cool-down", 60)
        ))
    );

    static Workout quick(int minutes) {
        return new Workout("quick", "Quick timer", minutes + " min", List.of(Step.timed("Quick timer", minutes * 60)));
    }

    static Workout find(String id, int quickMinutes) {
        if ("quick".equals(id)) return quick(quickMinutes);
        return PRESETS.stream().filter(workout -> workout.id().equals(id)).findFirst().orElse(null);
    }
}

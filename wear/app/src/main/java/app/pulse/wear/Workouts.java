package app.pulse.wear;

import java.util.List;

final class Workouts {
    record Step(String name, int seconds, int reps, boolean rest) {
        static Step timed(String name, int seconds) { return new Step(name, seconds, 0, false); }
        static Step reps(String name, int reps) { return new Step(name, 0, reps, false); }
        static Step rest(int seconds) { return new Step("Rest", seconds, 0, true); }
    }

    record Workout(String id, String title, String caption, List<Step> steps) {}

    private Workouts() {}

    static final List<Workout> PRESETS = List.of(
        new Workout("breathing", "Pranayam", "15 min", List.of(Step.timed("Pranayam", 900))),
        new Workout("walk", "Easy walk", "15 min", List.of(Step.timed("Easy walk", 900))),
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

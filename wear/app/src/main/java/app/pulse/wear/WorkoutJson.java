package app.pulse.wear;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class WorkoutJson {
    record Download(String date, List<Workouts.Workout> workouts) {}

    static Download download(String json) throws JSONException {
        var data = new JSONObject(json);
        var list = data.getJSONArray("workouts");
        if (list.length() > 16) throw new JSONException("Too many workouts");
        var workouts = new ArrayList<Workouts.Workout>();
        for (int i = 0; i < list.length(); i++) workouts.add(workout(list.getJSONObject(i)));
        return new Download(data.getString("date"), List.copyOf(workouts));
    }

    static Workouts.Workout workout(JSONObject data) throws JSONException {
        var list = data.getJSONArray("steps");
        if (list.length() == 0 || list.length() > 119) throw new JSONException("Invalid number of steps");
        var steps = new ArrayList<Workouts.Step>();
        for (int i = 0; i < list.length(); i++) {
            var step = list.getJSONObject(i);
            int seconds = step.getInt("seconds");
            int reps = step.getInt("reps");
            boolean rest = step.getBoolean("rest");
            if (seconds < 0 || seconds > 10_800 || reps < 0 || reps > 200
                || (seconds == 0) == (reps == 0) || (rest && reps > 0)) {
                throw new JSONException("Invalid step target");
            }
            steps.add(new Workouts.Step(step.getString("name"), seconds, reps, rest));
        }
        return new Workouts.Workout(data.getString("id"), data.getString("title"), data.getString("caption"), List.copyOf(steps));
    }

    static String snapshot(Workouts.Workout workout) {
        try {
            var list = new JSONArray();
            for (var step : workout.steps()) {
                list.put(new JSONObject().put("name", step.name()).put("seconds", step.seconds())
                    .put("reps", step.reps()).put("rest", step.rest()));
            }
            return new JSONObject().put("id", workout.id()).put("title", workout.title())
                .put("caption", workout.caption()).put("steps", list).toString();
        } catch (JSONException error) {
            throw new IllegalStateException(error);
        }
    }
}

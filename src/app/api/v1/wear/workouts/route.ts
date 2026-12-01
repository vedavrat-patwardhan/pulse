import { handleApiRequest } from "@/modules/api-access";
import { getWatchWorkouts, WORKOUT_SCOPE } from "@/modules/wear/device";

export const GET = (request: Request) => handleApiRequest(request, {
  route: "/api/v1/wear/workouts",
  scope: WORKOUT_SCOPE,
  parse: () => undefined,
  run: getWatchWorkouts,
});

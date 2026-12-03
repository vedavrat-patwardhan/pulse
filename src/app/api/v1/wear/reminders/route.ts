import { handleApiRequest } from "@/modules/api-access";
import { getAndroidReminderSettings } from "@/modules/notifications/application/android-settings";
import { REMINDER_SCOPE } from "@/modules/wear/device";

export const GET = (request: Request) => handleApiRequest(request, {
  route: "/api/v1/wear/reminders",
  scope: REMINDER_SCOPE,
  parse: () => undefined,
  run: getAndroidReminderSettings,
});

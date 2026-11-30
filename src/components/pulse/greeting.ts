/** Greeting for a local time: 05:00-11:59 morning, 12:00-16:59 afternoon, otherwise evening. */
export function greetingForHour(hour: number): "Good morning" | "Good afternoon" | "Good evening" {
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

export function greeting(date: Date): ReturnType<typeof greetingForHour> {
  return greetingForHour(date.getHours());
}

/** The hour (0-23) of an instant in `tz`. */
export function hourIn(date: Date, tz: string): number {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: tz }).format(date));
}

/** Greeting for an instant as seen in the user's timezone (not the device's). */
export function greetingIn(date: Date, tz: string): ReturnType<typeof greetingForHour> {
  return greetingForHour(hourIn(date, tz));
}

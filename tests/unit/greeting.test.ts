import { describe, expect, it } from "vitest";
import { greeting, greetingForHour } from "@/components/pulse/greeting";

describe("greetingForHour", () => {
  it.each([
    [0, "Good evening"],
    [4, "Good evening"],
    [5, "Good morning"],
    [11, "Good morning"],
    [12, "Good afternoon"],
    [16, "Good afternoon"],
    [17, "Good evening"],
    [23, "Good evening"],
  ])("hour %i -> %s", (hour, expected) => {
    expect(greetingForHour(hour)).toBe(expected);
  });

  it("uses the local hour of a Date", () => {
    expect(greeting(new Date(2026, 10, 30, 11, 59))).toBe("Good morning");
    expect(greeting(new Date(2026, 10, 30, 12, 0))).toBe("Good afternoon");
    expect(greeting(new Date(2026, 10, 30, 16, 59))).toBe("Good afternoon");
    expect(greeting(new Date(2026, 10, 30, 17, 0))).toBe("Good evening");
  });
});

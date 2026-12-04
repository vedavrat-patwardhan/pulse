import { describe, expect, it } from "vitest";
import { asksToLogDay } from "@/modules/assistant/domain/day-log";

describe("day review routing", () => {
  it("catches dictated reports with several actions and a programme pause", () => {
    expect(asksToLogDay("remove the routine that we have created for 16 weeks from my schedule I started gym workout today then did 3 sets of Goblet spots then I drunk 250 ml of water")).toBe(true);
    expect(asksToLogDay("I walked 1 km today then did 3 sets of squats and drank 250 mL")).toBe(true);
    expect(asksToLogDay("Pause the 16-week programme")).toBe(true);
  });
  it("keeps simple hydration and questions in regular chat", () => {
    expect(asksToLogDay("Log 250 mL of water now")).toBe(false);
    expect(asksToLogDay("How many sets of squats should I do?")).toBe(false);
    expect(asksToLogDay("Update my timeline. I woke at 6 and drank 400 mL. Going to the gym at 6:30, skipping all other morning activities.")).toBe(false);
    expect(asksToLogDay("Update my timeline for 2026-12-04: I woke at 6")).toBe(false);
  });
});

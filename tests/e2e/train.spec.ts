import { expect, test } from "@playwright/test";
import { clickAndSettle, deleteE2EActivities, requireE2EAccount, waitHydrated } from "./helpers";

requireE2EAccount();

test.describe("Train", () => {
  test("log a gym set, rest timer, finish with RPE, see the summary and history", async ({ page }) => {
    await page.goto("/train");
    await expect(page.getByRole("heading", { name: "Train", level: 1 })).toBeVisible();
    const today = page.getByRole("region", { name: "Today's session" });
    const resume = today.getByRole("link", { name: "Resume session" });
    const unplanned = today.getByRole("button", { name: "Start an unplanned workout" });
    const start = today.getByRole("button", { name: "Start", exact: true });
    await expect(resume.or(unplanned).or(start)).toBeVisible();
    if (await resume.isVisible()) {
      await waitHydrated(resume);
      await resume.click();
    } else if (await unplanned.isVisible()) {
      await waitHydrated(unplanned);
      await unplanned.click();
    } else {
      await waitHydrated(start);
      await start.click();
    }
    await expect(page).toHaveURL(/\/train\/session\/[\w-]+/);
    const sessionId = new URL(page.url()).pathname.split("/").pop()!;

    // Add an exercise if the session has none (an unplanned workout starts empty).
    const add = page.getByRole("button", { name: "Add exercise" }).first();
    await expect(add).toBeVisible();
    if ((await page.getByRole("navigation", { name: "Exercises" }).count()) === 0) {
      await add.click();
      const picker = page.getByRole("dialog", { name: "Add exercise" });
      await picker.getByRole("searchbox", { name: "Search exercises" }).fill("goblet");
      await picker.getByRole("button", { name: /^Goblet squat/ }).click();
    }

    // Log the next set using the steppers: weight +2.5 kg twice, reps +1.
    const logButton = page.getByRole("button", { name: /^Log set \d+/ }).first();
    await expect(logButton).toBeVisible();
    const weight = page.getByRole("group", { name: "Weight (kg)" }).first();
    const reps = page.getByRole("group", { name: "Reps" }).first();
    const weightBefore = Number(/(\d+(\.\d+)?)/.exec((await weight.getByRole("status").textContent()) ?? "")?.[1]);
    await weight.getByRole("button", { name: "Increase Weight (kg)" }).click();
    await weight.getByRole("button", { name: "Increase Weight (kg)" }).click();
    await expect(weight.getByRole("status")).toContainText(`${weightBefore + 5} kg`);
    await reps.getByRole("button", { name: "Increase Reps" }).click();
    await clickAndSettle(page, logButton);

    // The rest timer appears and counts.
    const rest = page.getByRole("timer", { name: "Rest timer" });
    await expect(rest).toBeVisible();
    await expect(rest.getByRole("button", { name: "Skip" })).toBeVisible();

    // Finish with an RPE and a note.
    await page.getByRole("button", { name: "Finish", exact: true }).click();
    const finish = page.getByRole("dialog", { name: "Finish workout" });
    await finish.getByRole("radio", { name: "7", exact: true }).check();
    await finish.getByRole("textbox", { name: "Notes" }).fill("E2E workout");
    await finish.getByRole("button", { name: "Finish workout" }).click();

    // Summary page.
    await expect(page).toHaveURL(new RegExp(`/train/history/${sessionId}`));
    await expect(page.getByRole("heading", { name: "Gym", level: 1 })).toBeVisible();
    await expect(page.getByText("Effort (RPE)")).toBeVisible();
    await expect(page.getByRole("definition").filter({ hasText: "7" }).first()).toBeVisible();

    // History lists it.
    await page.goto("/train/history");
    const sessions = page.getByRole("region", { name: "Sessions" });
    await expect(sessions.locator(`a[href="/train/history/${sessionId}"]`)).toBeVisible();
  });

  test("a run session shows the interval timer and can be ended", async ({ page }) => {
    await deleteE2EActivities(page);

    await page.getByRole("button", { name: "Add activity" }).first().click();
    const add = page.getByRole("dialog", { name: "Add activity", exact: true });
    await add.getByLabel("Title").fill("E2E run");
    await add.getByRole("button", { name: /Category/ }).click();
    await page.getByRole("option", { name: "Run", exact: true }).click();
    await add.getByRole("button", { name: "Add activity" }).click();
    await expect(add).toBeHidden();

    await page.getByRole("region", { name: "Timeline" }).getByRole("button", { name: /E2E run/ }).click();
    const sheet = page.getByRole("dialog", { name: "Activity", exact: true });
    await sheet.getByRole("button", { name: "Start run" }).click();
    await expect(page).toHaveURL(/\/train\/run\/[\w-]+/);

    await expect(page.getByRole("heading", { name: "Run", level: 1 })).toBeVisible();
    const timer = page.getByRole("region", { name: "Interval timer" });
    await expect(timer).toBeVisible();
    await expect(timer.getByRole("button", { name: "Pause" })).toBeVisible();

    await page.getByRole("button", { name: "End", exact: true }).click();
    const finish = page.getByRole("dialog", { name: "Finish run" });
    await expect(finish.getByRole("button", { name: "Save run" })).toBeVisible();
    await expect(finish.getByRole("textbox", { name: "Distance (km)" })).toBeVisible();

    // Discard so no stray run lands in the history; the first tap asks, the second confirms.
    await finish.getByRole("button", { name: "Discard run" }).click();
    await finish.getByRole("button", { name: "Tap again to discard" }).click();
    await expect(page).not.toHaveURL(/\/train\/run\//);

    await deleteE2EActivities(page);
  });
});

import { expect, test } from "@playwright/test";
import { clickAndSettle, pickTime, requireE2EAccount, typeStepper, waitHydrated } from "./helpers";

requireE2EAccount();

test.describe("Recovery, sleep, steps and body", () => {
  test("daily check-in: answer all 7 scales and save", async ({ page }) => {
    await page.goto("/today");
    const quick = page.getByRole("region", { name: "Quick log" });
    const open = quick.getByRole("button", { name: /^Check-in/ });
    await expect(open).toBeVisible();
    await open.click();
    const sheet = page.getByRole("dialog", { name: /check-in$/ });
    await expect(sheet).toBeVisible();
    // A fresh check-in cannot be saved until something is answered; an existing one opens for editing.
    if ((await sheet.getByText("0 of 7 answered").count()) > 0) {
      await expect(sheet.getByRole("button", { name: "Save" })).toBeDisabled();
    }

    const scales = ["Energy", "Mood", "Stress", "Soreness", "Fatigue", "Motivation", "How recovered do you feel?"];
    for (const [i, name] of scales.entries()) {
      const group = sheet.getByRole("radiogroup", { name: `${name}, 1 to 5` });
      await group.getByRole("radio", { name: String((i % 5) + 1), exact: true }).click();
    }
    await expect(sheet.getByText("7 of 7 answered")).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Save" })).toBeEnabled();
    await clickAndSettle(page, sheet.getByRole("button", { name: "Save" }));
    await expect(sheet).toBeHidden();

    await expect(quick.getByRole("button", { name: /^Check-in done/ })).toBeVisible();
    await page.goto("/me/recovery");
    const today = page.getByRole("region", { name: "Today’s check-in" });
    await expect(today.getByRole("term").filter({ hasText: "Energy" })).toBeVisible();
    await expect(today.getByRole("definition").first()).toHaveText("1/5");
  });

  test("pain: pick an area on the body map, intensity, save, ease-off hint, delete", async ({ page }) => {
    await page.goto("/me/recovery");
    await expect(page.getByRole("heading", { name: "Recovery", level: 1 })).toBeVisible();
    const painLog = page.getByRole("region", { name: "Pain log" });
    // Remove leftovers from an interrupted earlier run.
    const mine = painLog.getByRole("listitem").filter({ hasText: "E2E pain" });
    for (let left = await mine.count(); left > 0; left--) {
      await mine.first().getByRole("button", { name: "Delete" }).click();
      await page.getByRole("dialog", { name: "Delete this entry?" }).getByRole("button", { name: "Delete" }).click();
      await expect(page.getByRole("dialog", { name: "Delete this entry?" })).toBeHidden();
      await expect(mine).toHaveCount(left - 1);
    }

    await page.getByRole("button", { name: "Log pain" }).first().click();
    const sheet = page.getByRole("dialog", { name: "Log pain" });
    await expect(sheet.getByRole("button", { name: "Log pain" })).toBeDisabled();

    await sheet.getByRole("radiogroup", { name: "Body map, front view" }).getByRole("radio", { name: "Knee" }).click();
    await expect(sheet.getByText("Selected: Knee")).toBeVisible();
    await sheet.getByRole("radiogroup", { name: "Side" }).getByRole("radio").first().click();

    const intensity = sheet.getByRole("radiogroup", { name: "Intensity, 0 to 10" });
    // The warning logic: a mild value stays quiet, a high one suggests easing off.
    await intensity.getByRole("radio", { name: "3", exact: true }).click();
    await expect(sheet.getByText("Worth easing off")).toHaveCount(0);
    await intensity.getByRole("radio", { name: "8", exact: true }).click();
    await expect(sheet.getByText("Worth easing off")).toBeVisible();
    await expect(sheet.getByText(/physiotherapist or doctor/)).toBeVisible();
    await intensity.getByRole("radio", { name: "3", exact: true }).click();
    await expect(sheet.getByText("Worth easing off")).toHaveCount(0);

    await sheet.getByRole("button", { name: /^Type:/ }).click();
    await page.getByRole("option", { name: "Ache", exact: true }).click();
    await sheet.getByRole("textbox", { name: /^Note/ }).fill("E2E pain");
    await expect(sheet.getByRole("button", { name: "Log pain" })).toBeEnabled();
    await clickAndSettle(page, sheet.getByRole("button", { name: "Log pain" }));
    await expect(sheet).toBeHidden();

    const entry = painLog.getByRole("listitem").filter({ hasText: "E2E pain" });
    await expect(entry).toHaveCount(1);
    await expect(entry).toContainText("Knee");
    await expect(entry).toContainText("3/10");

    await entry.getByRole("button", { name: "Delete" }).click();
    await clickAndSettle(page, page.getByRole("dialog", { name: "Delete this entry?" }).getByRole("button", { name: "Delete" }));
    await expect(painLog.getByRole("listitem").filter({ hasText: "E2E pain" })).toHaveCount(0);
  });

  test("sleep log: bedtime, wake time, quality, duration shows", async ({ page }) => {
    // The Today quick button disappears once last night is logged, so go through the sleep page.
    await page.goto("/me/sleep");
    const logNight = page.getByRole("button", { name: "Log a night" });
    await waitHydrated(logNight);
    await logNight.click();
    const sheet = page.getByRole("dialog", { name: /^(Log|Edit) sleep$/ });
    await pickTime(page, sheet.getByRole("button", { name: "Bedtime" }), "23:00");
    await pickTime(page, sheet.getByRole("button", { name: "Wake time" }), "06:30");
    await expect(sheet.getByText(/7 ?h 30/)).toBeVisible();
    await sheet.getByRole("radiogroup", { name: "Quality" }).getByRole("radio", { name: "4 out of 5" }).click();
    await clickAndSettle(page, sheet.getByRole("button", { name: "Save" }));
    await expect(sheet).toBeHidden();

    await expect(page.getByRole("region", { name: "Last night" })).toContainText("7h 30m");
  });

  test("steps entry saves and shows on the steps page", async ({ page }) => {
    await page.goto("/me/steps");
    const open = page.getByRole("button", { name: /^(Log steps|Edit today|Log another day)$/ }).first();
    await waitHydrated(open);
    await open.click();
    const sheet = page.getByRole("dialog", { name: /^(Log|Edit) steps$/ });
    await typeStepper(sheet.getByRole("group", { name: "Steps" }), 6500);
    await expect(sheet.getByRole("status").filter({ hasText: "Steps:" })).toContainText("6500");
    await clickAndSettle(page, sheet.getByRole("button", { name: "Save" }));
    await expect(sheet).toBeHidden();

    await page.goto("/me/steps");
    await expect(page.getByRole("region", { name: "Today" }).getByText("6,500", { exact: true })).toBeVisible();
  });

  test("body: add a weight entry", async ({ page }) => {
    await page.goto("/me/body");
    await page.getByRole("button", { name: "Add entry" }).first().click();
    const sheet = page.getByRole("dialog", { name: "Add entry" });
    await expect(sheet.getByRole("button", { name: "Measurement: Weight" })).toBeVisible();
    await sheet.getByRole("textbox", { name: "Value" }).fill("72.4");
    await clickAndSettle(page, sheet.getByRole("button", { name: "Save entry" }));
    await expect(sheet).toBeHidden();

    const weight = page.getByRole("region", { name: "Weight", exact: true });
    await expect(weight).toContainText("72.4");
    await expect(weight).not.toContainText("No weight entries yet");
  });
});

import { expect, test } from "@playwright/test";
import { clickAndSettle, deleteE2EActivities, requireE2EAccount, waterTotal } from "./helpers";

requireE2EAccount();

test.describe("Today (J1/J3)", () => {
  test("loads with a greeting, the timeline and the quick log", async ({ page }) => {
    await page.goto("/today");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Good (morning|afternoon|evening)/);
    await expect(page.getByRole("region", { name: "Timeline" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Timeline" }).getByRole("list")).toBeVisible();
    await expect(page.getByRole("region", { name: "Quick log" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Synced/ })).toBeVisible();
  });

  test("start an activity, see it in progress, complete it, then delete it", async ({ page }) => {
    await deleteE2EActivities(page);

    await page.getByRole("button", { name: "Add activity" }).first().click();
    const add = page.getByRole("dialog", { name: "Add activity" });
    await add.getByLabel("Title").fill("E2E activity");
    await add.getByRole("button", { name: "Add activity" }).click();
    await expect(add).toBeHidden();

    await page.getByRole("region", { name: "Timeline" }).getByRole("button", { name: /E2E activity/ }).click();
    const sheet = page.getByRole("dialog", { name: "Activity", exact: true });
    await expect(sheet.getByText("Upcoming").first()).toBeVisible();

    await sheet.getByRole("button", { name: "Start", exact: true }).click();
    await expect(sheet.getByText("In progress").first()).toBeVisible();

    await sheet.getByRole("button", { name: "Complete", exact: true }).click();
    await expect(sheet.getByText("Completed").first()).toBeVisible();

    await sheet.getByRole("button", { name: "Delete activity" }).click();
    await page.getByRole("dialog", { name: "Delete this activity?", exact: true }).getByRole("button", { name: "Delete" }).click();
    await expect(page.getByRole("region", { name: "Timeline" }).getByRole("button", { name: /E2E activity/ })).toHaveCount(0);
  });

  test("the catch-up Review sheet works when it is offered", async ({ page }) => {
    await page.goto("/today");
    await expect(page.getByRole("region", { name: "Timeline" })).toBeVisible();
    const review = page.getByRole("button", { name: "Review", exact: true });
    test.skip(!(await review.isVisible()), "No earlier unlogged activities today, so no catch-up prompt");
    await review.click();
    const sheet = page.getByRole("dialog", { name: "Earlier activities" });
    await expect(sheet.getByRole("button", { name: "Mark all done" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Skip all" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Apply" })).toBeDisabled();
    // Pick one and the Apply button enables; Cancel leaves everything untouched.
    await sheet.getByRole("button", { name: "Done", exact: true }).first().click();
    await expect(sheet.getByRole("button", { name: "Apply" })).toBeEnabled();
    await sheet.getByRole("button", { name: "Cancel" }).click();
    await expect(sheet).toBeHidden();
    await expect(review).toBeVisible();
  });

  test("Adjust day previews the shift and Cancel leaves times unchanged", async ({ page }) => {
    await page.goto("/today");
    await expect(page.getByRole("region", { name: "Timeline" })).toBeVisible();
    const adjust = page.getByRole("button", { name: "Adjust", exact: true });
    test.skip(!(await adjust.isVisible()), "Nothing is left to adjust today");
    const timeline = page.getByRole("region", { name: "Timeline" });
    const before = await timeline.innerText();

    await adjust.click();
    const dialog = page.getByRole("dialog", { name: "Adjust the rest of the day" });
    await expect(dialog.getByRole("radiogroup", { name: "Shift by minutes" })).toBeVisible();
    await dialog.getByRole("radio", { name: "+15" }).click();
    await expect(dialog.getByRole("listitem").filter({ hasText: "→" }).first()).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();

    await page.reload();
    await expect(timeline).toBeVisible();
    expect(await timeline.innerText()).toBe(before);
  });

  test("+250 ml shows the Undo toast, updates the total, and Undo reverts it", async ({ page }) => {
    const baseline = await waterTotal(page);

    await page.goto("/today");
    await page.getByRole("button", { name: "+250 ml" }).click();
    const toast = page.getByRole("status").filter({ hasText: "Added 250 ml of water" });
    await expect(toast).toBeVisible();

    // The first tap sticks.
    expect(await waterTotal(page)).toBe(baseline + 250);

    // Second tap, then Undo from the toast reverts just that tap.
    await page.goto("/today");
    await page.getByRole("button", { name: "+250 ml" }).click();
    const toast2 = page.getByRole("status").filter({ hasText: "Added 250 ml of water" });
    await clickAndSettle(page, toast2.getByRole("button", { name: "Undo" }));
    await expect.poll(async () => waterTotal(page), { timeout: 15_000 }).toBe(baseline + 250);

    // Clean up the first tap through the water page's own Undo.
    await clickAndSettle(page, page.getByRole("button", { name: "Undo" }).first());
    await expect.poll(async () => waterTotal(page), { timeout: 15_000 }).toBe(baseline);
  });
});

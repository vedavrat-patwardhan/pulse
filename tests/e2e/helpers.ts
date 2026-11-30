import { expect, test, type Locator, type Page } from "@playwright/test";

/** Authenticated specs skip (rather than fail) when no E2E account is configured. */
export function requireE2EAccount() {
  test.skip(
    !process.env.E2E_EMAIL || !process.env.E2E_PASSWORD,
    "E2E_EMAIL / E2E_PASSWORD not set; skipping authenticated spec",
  );
}

/** Today's water total in ml, read from the water history page (0 when nothing is logged). */
export async function waterTotal(page: Page): Promise<number> {
  await page.goto("/nutrition/water");
  await expect(page.getByRole("heading", { name: "Water history", level: 1 })).toBeVisible();
  const total = page.getByText(/^Total today: /);
  const empty = page.getByText("No water logged yet");
  await expect(total.or(empty)).toBeVisible();
  if (await empty.isVisible()) return 0;
  const text = (await total.textContent()) ?? "";
  return Number(text.replace(/[^0-9]/g, ""));
}

/** Removes any "E2E activity" / "E2E run" rows left on today's timeline by an earlier, interrupted run. */
export async function deleteE2EActivities(page: Page) {
  await page.goto("/today");
  await expect(page.getByRole("region", { name: "Timeline" })).toBeVisible();
  const row = page.getByRole("region", { name: "Timeline" }).getByRole("button", { name: /E2E (activity|run)/ });
  for (let left = await row.count(); left > 0; left--) {
    await row.first().click();
    const sheet = page.getByRole("dialog", { name: "Activity", exact: true });
    await sheet.getByRole("button", { name: "Delete activity" }).click();
    await page.getByRole("dialog", { name: "Delete this activity?", exact: true }).getByRole("button", { name: "Delete" }).click();
    await expect(sheet).toBeHidden();
    await expect(row).toHaveCount(left - 1);
  }
}

/** Clicks, then waits for the network to go quiet (the server round trip finished) so a following navigation cannot abort it. */
export async function clickAndSettle(page: Page, target: Locator) {
  await waitHydrated(target);
  await target.click();
  await page.waitForLoadState("networkidle");
}

/** Waits until React has attached its handlers to the element, so an early click is not lost. */
export async function waitHydrated(target: Locator) {
  await expect
    .poll(() => target.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps"))))
    .toBe(true);
}

/**
 * Clicks a swipe-row's hidden Delete action. The actions only become clickable on hover or focus,
 * so focus the row first (works for mouse, touch and keyboard layouts alike).
 */
export async function clickRowDelete(row: Locator) {
  await row.getByRole("button").first().focus();
  await row.getByRole("button", { name: "Delete" }).click();
}

/** Sets a TimePicker (its trigger button is named after the field) by typing the time. */
export async function pickTime(page: Page, trigger: Locator, time: string) {
  await trigger.click();
  const picker = page.getByRole("dialog", { name: "Choose a time" });
  await picker.getByRole("textbox", { name: "Type a time" }).fill(time);
  await picker.getByRole("button", { name: "Done" }).click();
  await expect(picker).toBeHidden();
}

/** Types an exact number into a StepperInput (click the value to reveal its input). */
export async function typeStepper(group: Locator, value: number) {
  await group.locator("div.cursor-text").click();
  await group.getByRole("textbox").fill(String(value));
  await group.page().keyboard.press("Enter");
}

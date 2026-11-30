import { expect, test } from "@playwright/test";

test("signed-out visit to /today lands on /login with an email field", async ({ page }) => {
  await page.goto("/today");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByLabel(/email/i)).toBeVisible();
});

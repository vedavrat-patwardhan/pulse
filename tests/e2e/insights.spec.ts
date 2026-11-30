import { expect, test } from "@playwright/test";
import { requireE2EAccount, waitHydrated } from "./helpers";

requireE2EAccount();

test.describe("Insights", () => {
  test("loads and switches the range between 7d and 30d", async ({ page }) => {
    await page.goto("/insights");
    await expect(page.getByRole("heading", { name: "Insights", level: 1 })).toBeVisible();
    const range = page.getByRole("radiogroup", { name: "Date range" });
    await expect(range.getByRole("radio", { name: "30d" })).toBeChecked();
    await expect(page.getByText(/· 30 days/)).toBeVisible();
    await expect(page.getByRole("region", { name: "Training" })).toBeVisible();

    await waitHydrated(range.getByRole("radio", { name: "7d" }));
    await range.getByRole("radio", { name: "7d" }).click();
    await expect(range.getByRole("radio", { name: "7d" })).toBeChecked();
    await expect(page.getByText(/· 7 days/)).toBeVisible();

    await range.getByRole("radio", { name: "30d" }).click();
    await expect(page.getByText(/· 30 days/)).toBeVisible();
  });

  test("a deep dive page opens from a card and has its own range bar", async ({ page }) => {
    await page.goto("/insights");
    const details = page.getByRole("main").getByRole("link", { name: /^[\w ]+ details$/ }).first();
    await expect(details).toBeVisible();
    await details.click();
    await expect(page).toHaveURL(/\/insights\/[a-z-]+/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to Insights" })).toBeVisible();
    const range = page.getByRole("radiogroup", { name: "Date range" });
    await waitHydrated(range.getByRole("radio", { name: "7d" }));
    await range.getByRole("radio", { name: "7d" }).click();
    await expect(page).toHaveURL(/range=7d/);
    await expect(range.getByRole("radio", { name: "7d" })).toBeChecked();
  });

  test("reports list opens a weekly report", async ({ page }) => {
    await page.goto("/insights/reports");
    await expect(page.getByRole("heading", { name: "Reports", level: 1 })).toBeVisible();
    await expect(page.getByRole("region", { name: "Weeks" }).getByRole("link").first()).toBeVisible();
    await expect(page.getByRole("region", { name: "Months" }).getByRole("link").first()).toBeVisible();
    await page.getByRole("region", { name: "Weeks" }).getByRole("link").first().click();
    await expect(page).toHaveURL(/\/insights\/reports\/week\/\d{4}-\d{2}-\d{2}/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("assessments page renders with its safety note", async ({ page }) => {
    await page.goto("/insights/assessments");
    await expect(page.getByRole("heading", { name: "Fitness assessments", level: 1 })).toBeVisible();
    await expect(page.getByText("Self-paced checks, not tests of your limits")).toBeVisible();
    await expect(page.getByRole("button", { name: "Record assessment" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Schedule" })).toBeVisible();
  });
});

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { requireE2EAccount } from "./helpers";

const SIGNED_IN_PAGES = ["/today", "/plan", "/train", "/nutrition", "/insights", "/me"];

/** Fails on critical and serious axe violations only (WCAG A/AA and best practices). */
async function expectNoSeriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze();
  // Known, documented exception: the installed Hairline WeekCalendar (src/components/week-calendar.tsx)
  // labels each event "Title, Monday 9:30 AM to 10:00 AM" while it paints "Title 9:30am". The visible
  // text is not a substring of the label (axe 2.5.3 "label in name"), and the component owns both.
  const isHairlineCalendarEvent = (rule: string, html: string) => rule === "label-content-name-mismatch" && html.includes("data-event-id");
  const bad = results.violations
    .map((v) => ({ ...v, nodes: v.nodes.filter((n) => !isHairlineCalendarEvent(v.id, n.html)) }))
    .filter((v) => v.nodes.length > 0 && (v.impact === "critical" || v.impact === "serious"));
  const summary = bad.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).slice(0, 5).join(" | ")}`);
  expect(summary, summary.join("\n")).toEqual([]);
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("/login has no serious accessibility violations and fits 375px", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/login");
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expectNoSeriousViolations(page);
    await expectNoHorizontalScroll(page);
  });
});

test.describe("signed in", () => {
  requireE2EAccount();

  for (const path of SIGNED_IN_PAGES) {
    test(`${path}: no serious accessibility violations`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      // Let streamed sections and entry animations settle before scanning.
      await page.waitForLoadState("networkidle");
      await expectNoSeriousViolations(page);
    });

    test(`${path}: no horizontal scroll at 375px`, async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expectNoHorizontalScroll(page);
    });
  }
});

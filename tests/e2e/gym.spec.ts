import { expect, test } from "@playwright/test";
import { gymSchema, completedWorkouts } from "../../src/modules/gym/model";
import { readFileSync } from "node:fs";

test("Gym · load starter, log one set, finish early and sync", async ({ page }) => {
  const owner = "synthetic-gym-user";
  await page.clock.install({ time: new Date("2026-12-26T08:00:00Z") });
  let state: unknown = null,
    rev = 0;
  let saved: unknown;
  await page.route("**/gym/index.html", (r) =>
    r.fulfill({ contentType: "text/html", body: readFileSync("public/gym/index.html", "utf8") }),
  );
  await page.route("**/api/gym/**", (r) => {
    const req = r.request(),
      path = new URL(req.url()).pathname.slice(9);
    if (path === "me") return r.fulfill({ json: { user: { id: owner, name: "Pulse" } } });
    expect(req.headers()["x-gym-owner"]).toBe(owner);
    if (path === "config") return r.fulfill({ json: { signed_in: true, allow_guest: false, coach: null } });
    if (path === "data" || path === "data/rev") {
      if (req.method() === "PUT") {
        const body = req.postDataJSON();
        expect(body.baseRev).toBe(rev);
        saved = body;
        state = body.state;
        rev++;
      }
      return r.fulfill({ json: { state, rev, wid: null } });
    }
    return r.fulfill({ status: 404, json: { error: "Unavailable" } });
  });
  page.setDefaultTimeout(7000);
  await page.addLocatorHandler(page.getByText("Want a 1-minute tour?", { exact: true }), async () => {
    await page.getByRole("button", { name: "Skip", exact: true }).click();
  });
  await page.goto("/gym/index.html#/plan");
  const click = (text: string) => page.getByText(text, { exact: true }).last().click();
  await click("Load starter plan");
  await click("Full Body");
  await expect.poll(() => rev).toBeGreaterThan(0);
  await click("Start");
  await expect(page.getByRole("heading", { name: "Start workout" })).toBeVisible();
  await click("Full Body A");
  await click("One at a time");
  await page.getByRole("button", { name: "Set 1: Weight (kg): Increase", exact: true }).click();
  await page.locator('[aria-label="Set 1 done"]').click();
  await page
    .getByText(/Finish workout early/)
    .first()
    .click();
  await click("Finish workout");
  await expect.poll(() => gymSchema.parse(saved).state.workouts.length).toBe(1);
  const gym = gymSchema.parse(saved);
  expect(Object.keys(gym.schedule ?? {})).toHaveLength(42);
  expect(completedWorkouts(gym, "Asia/Kolkata")[0].entries[0].sets).toHaveLength(1);
});

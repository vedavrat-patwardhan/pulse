import { expect, test } from "@playwright/test";
import { gymSchema, completedWorkouts } from "../../src/modules/gym/model";
import { readFileSync } from "node:fs";

import { buildHandoff } from "../../src/modules/gym/handoff";
for (const watch of [false, true])
  test(
    watch ? "Gym · finish on watch and return to history" : "Gym · load starter, log one set, finish early and sync",
    async ({ page }) => {
      const owner = "synthetic-gym-user";
      await page.clock.install({ time: new Date("2026-12-26T08:00:00Z") });
      let state: unknown = null,
        rev = 0;
      let saved: unknown;
      let waiting = false;
      let finished = "";
      await page.route("**/gym/index.html", (r) =>
        r.fulfill({ contentType: "text/html", body: readFileSync("public/gym/index.html", "utf8") }),
      );
      await page.route("**/api/gym/**", (r) => {
        const req = r.request(),
          path = new URL(req.url()).pathname.slice(9);
        if (path === "me") return r.fulfill({ json: { user: { id: owner, name: "Pulse" } } });
        expect(req.headers()["x-gym-owner"]).toBe(owner);
        if (path === "live") {
          if (req.method() === "POST") {
            const body = req.postDataJSON();
            waiting = body.action === "offer";
            if (waiting) {
              expect(body.rev).toBe(rev);
              const active = (state as { active: { id: string; start: number } }).active;
              const handoff = buildHandoff(gymSchema.parse(saved), active, "abc", active.start + 1000);
              expect(handoff.done).toBe(1);
              expect(handoff.workoutId).toBe(body.workoutId);
              expect(handoff.items[0].name).not.toMatch(/^Exercise /);
            }
          }
          if (finished) return r.fulfill({ json: { status: "finished", workoutId: finished } });
          return r.fulfill({
            json: waiting
              ? { status: "waiting", title: "Full Body A", transfer: "abc", done: 1, remaining: 17 }
              : { status: "none" },
          });
        }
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
      await click("Send to watch");
      await expect(page.getByText("Ready for your watch")).toBeVisible();
      if (watch) {
        const current = state as { active: { id: string; start: number } };
        finished = current.active.id;
        state = {
          ...current,
          active: null,
          _ts: current.active.start + 60000,
          workouts: [{ ...current.active, end: current.active.start + 60000, vol: 40, prs: [] }],
        };
        rev++;
        await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
        await expect(page).toHaveURL(/#\/history/);
        await expect(page.getByText("Send to watch")).toHaveCount(0);
        return;
      }
      await click("Stay on phone");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page
        .getByText(/Finish workout early/)
        .first()
        .click();
      await click("Finish workout");
      await expect.poll(() => gymSchema.parse(saved).state.workouts.length).toBe(1);
      const gym = gymSchema.parse(saved);
      expect(Object.keys(gym.schedule ?? {})).toHaveLength(42);
      expect(completedWorkouts(gym, "Asia/Kolkata")[0].entries[0].sets).toHaveLength(1);
    },
  );

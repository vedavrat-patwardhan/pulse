import { expect, test } from "@playwright/test";
import { clickAndSettle, requireE2EAccount, waitHydrated, waterTotal } from "./helpers";

requireE2EAccount();

test("J6: water logged offline is saved on the device, syncs once when back online", async ({ page, context }) => {
  const baseline = await waterTotal(page);

  await page.goto("/today");
  // The pill's visible text morphs between labels, so read its aria-label, which is always the current state.
  const pill = page.getByRole("link", { name: /Open sync details/ });
  await expect(pill).toHaveAttribute("aria-label", /^Synced/);
  const add = page.getByRole("button", { name: "+250 ml" });
  await waitHydrated(add);

  await context.setOffline(true);
  await expect(pill).toHaveAttribute("aria-label", /^Offline/);

  // The offline banner pushes the quick log down: let the layout settle before tapping.
  await expect(page.getByText("You're offline.")).toBeVisible();
  await expect(add).toBeVisible();
  await add.click();
  await expect(page.getByRole("status").filter({ hasText: "Saved on this device" }).first()).toBeVisible();
  // The pill still reads Offline and counts the change waiting to sync.
  await expect(pill).toHaveAttribute("aria-label", /^Offline · 1 pending/);

  await context.setOffline(false);
  await expect(pill).toHaveAttribute("aria-label", /^Synced/, { timeout: 15_000 });

  // Exactly one 250 ml entry landed on the server, and it is still there after a reload.
  expect(await waterTotal(page)).toBe(baseline + 250);
  await page.reload();
  expect(await waterTotal(page)).toBe(baseline + 250);

  // Clean up through the water page's own Undo.
  await clickAndSettle(page, page.getByRole("button", { name: "Undo" }).first());
  await expect.poll(async () => waterTotal(page), { timeout: 15_000 }).toBe(baseline);
});

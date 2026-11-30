import { expect, test, type Page } from "@playwright/test";
import { clickAndSettle, clickRowDelete, requireE2EAccount, waitHydrated } from "./helpers";

requireE2EAccount();

const totals = (page: Page) => page.getByRole("region", { name: "Calories and macros" });

/** Today's kcal and protein read from the Nutrition screen. */
async function readTotals(page: Page) {
  await page.goto("/nutrition");
  await expect(totals(page)).toBeVisible();
  const text = await totals(page).innerText();
  const kcal = Number(/([\d,]+)\s*kcal/.exec(text)?.[1]?.replace(/,/g, ""));
  const protein = Number(/Protein\s+([\d.,]+)\s*g/.exec(text)?.[1]?.replace(/,/g, ""));
  return { kcal, protein, text };
}

test("log roti to snack, edit the quantity, delete with Undo (J2)", async ({ page }) => {
  const before = await readTotals(page);
  expect(Number.isFinite(before.kcal)).toBe(true);

  // Search and open the food.
  await page.goto("/nutrition/log/snack");
  const search = page.getByRole("searchbox", { name: "Search foods" });
  await waitHydrated(search);
  await search.fill("roti");
  await page.getByRole("button", { name: /^Roti \(phulka\)/ }).click();

  // The detail shows the estimate marker; set 2 pieces and watch the kcal line update.
  await expect(page.getByText(/≈ estimate/)).toBeVisible();
  const quantity = page.getByRole("group", { name: "Quantity" });
  await quantity.getByRole("button", { name: "Increase Quantity" }).click();
  await quantity.getByRole("button", { name: "Increase Quantity" }).click();
  await expect(quantity.getByRole("status")).toHaveText(/Quantity: 2\s*$/);
  await expect(page.getByText(/^200 kcal · P 6 g/)).toBeVisible();
  await clickAndSettle(page, page.getByRole("button", { name: "Add to snack" }));

  // Totals rose by the 200 kcal, and the day says it includes an estimate.
  await expect.poll(async () => (await readTotals(page)).kcal).toBe(before.kcal + 200);
  const afterAdd = await readTotals(page);
  expect(afterAdd.protein).toBeGreaterThan(before.protein);
  await expect(totals(page).getByText(/≈ includes \d+ estimate/)).toBeVisible();

  // Edit the quantity of one of today's roti entries (2 -> 2.5).
  const snack = page.getByRole("region", { name: "Snack" });
  const entry = snack.getByRole("group", { name: "Roti (phulka)" }).filter({ hasText: "2 ×" }).first();
  await entry.getByRole("button").first().click();
  const editor = page.getByRole("dialog", { name: "Roti (phulka)" });
  await editor.getByRole("button", { name: "Increase Quantity" }).click();
  await expect(editor.getByRole("status").filter({ hasText: "Quantity" })).toHaveText(/Quantity: 2\.5\s*$/);
  await clickAndSettle(page, editor.getByRole("button", { name: "Save" }));
  await expect(editor).toBeHidden();
  const afterEdit = await readTotals(page);
  expect(afterEdit.kcal).toBe(before.kcal + 250);

  // Delete it: the toast offers Undo, which restores it.
  const mine = snack.getByRole("group", { name: "Roti (phulka)" }).filter({ hasText: "2.5 ×" }).first();
  await expect(mine).toBeVisible();
  await clickRowDelete(mine);
  const toast = page.getByRole("status").filter({ hasText: "Undo" });
  await expect(toast).toBeVisible();
  await clickAndSettle(page, toast.getByRole("button", { name: "Undo" }));
  expect((await readTotals(page)).kcal).toBe(before.kcal + 250);

  // Delete again for real and let the totals fall back to where they started.
  const again = snack.getByRole("group", { name: "Roti (phulka)" }).filter({ hasText: "2.5 ×" }).first();
  await clickRowDelete(again);
  await page.waitForLoadState("networkidle");
  await expect.poll(async () => (await readTotals(page)).kcal).toBe(before.kcal);
});

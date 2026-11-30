import { expect, test } from "@playwright/test";
import { clickAndSettle, requireE2EAccount, waitHydrated } from "./helpers";

requireE2EAccount();

test.describe("Export and API access", () => {
  test("JSON export downloads a valid PULSE file", async ({ page }) => {
    await page.goto("/me/export");
    await expect(page.getByRole("heading", { name: "Data export", level: 1 })).toBeVisible();
    const link = page.getByRole("link", { name: "Download JSON" });
    await expect(link).toBeVisible();
    await waitHydrated(link);

    const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
    expect(download.suggestedFilename()).toMatch(/^pulse.*\.json$/i);
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    expect(data.app).toBe("PULSE");
  });

  test("create a token, see the secret once, call the API with it, revoke it", async ({ page, playwright }) => {
    await page.goto("/me/api");
    await expect(page.getByRole("heading", { name: "API access", level: 1 })).toBeVisible();
    const tokens = page.getByRole("region", { name: "Tokens" });
    await expect(tokens.getByRole("listitem").first().or(tokens.getByText("No tokens yet."))).toBeVisible();

    // Revoke leftovers from an interrupted run so the active-token cap is never hit.
    const leftovers = tokens.getByRole("listitem").filter({ hasText: "E2E token" }).filter({ hasText: "Active" });
    for (let left = await leftovers.count(); left > 0; left--) {
      await leftovers.first().getByRole("button", { name: "Revoke" }).click();
      await clickAndSettle(page, page.getByRole("dialog", { name: "Revoke this token?" }).getByRole("button", { name: "Revoke" }));
      await expect(page.getByRole("dialog", { name: "Revoke this token?" })).toBeHidden();
      await expect(leftovers).toHaveCount(left - 1);
    }

    const create = page.getByRole("button", { name: "Create token" });
    await waitHydrated(create);
    await create.click();
    const dialog = page.getByRole("dialog", { name: "Create a token" });
    await dialog.getByLabel("Name").fill("E2E token");
    await dialog.getByRole("checkbox", { name: /Summaries/ }).check();
    await dialog.getByRole("button", { name: "Create", exact: true }).click();

    // The secret is shown once.
    const secretDialog = page.getByRole("dialog", { name: "Copy your token now" });
    const secret = (await secretDialog.locator("code").textContent())?.trim() ?? "";
    expect(secret.length).toBeGreaterThan(20);
    await secretDialog.getByRole("button", { name: /I've saved it|Done/ }).click();
    await expect(secretDialog).toBeHidden();
    await expect(page.getByText(secret)).toHaveCount(0);

    const row = tokens.getByRole("listitem").filter({ hasText: "E2E token" }).filter({ hasText: "Active" });
    await expect(row).toHaveCount(1);

    // Use it from a cookie-less client.
    const api = await playwright.request.newContext({ baseURL: "http://localhost:3000" });
    // The summary needs a date range; yesterday and the 6 days before it are always in the past.
    const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
    const url = `/api/v1/health/summary?from=${day(7)}&to=${day(1)}`;
    const ok = await api.get(url, { headers: { Authorization: `Bearer ${secret}` } });
    expect(ok.status()).toBe(200);
    expect(ok.headers()["content-type"]).toMatch(/json/);
    expect(await ok.json()).toBeTruthy();

    // Revoke, then the same call is refused.
    await row.getByRole("button", { name: "Revoke" }).click();
    await clickAndSettle(page, page.getByRole("dialog", { name: "Revoke this token?" }).getByRole("button", { name: "Revoke" }));
    await expect(tokens.getByRole("listitem").filter({ hasText: "E2E token" }).filter({ hasText: "Active" })).toHaveCount(0);
    const refused = await api.get(url, { headers: { Authorization: `Bearer ${secret}` } });
    expect(refused.status()).toBe(401);

    const anonymous = await api.get(url);
    expect(anonymous.status()).toBe(401);
    await api.dispose();
  });
});

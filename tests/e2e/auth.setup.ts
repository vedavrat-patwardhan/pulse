import { expect, test as setup } from "@playwright/test";

const authFile = "tests/e2e/.auth/user.json";

setup("sign in once and save the session", async ({ page }) => {
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  setup.skip(!email || !password, "E2E_EMAIL / E2E_PASSWORD not set; skipping authenticated specs");

  await page.goto("/login");
  await page.getByLabel(/email/i).fill(email!);
  await page.getByLabel(/password/i).fill(password!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/today/, { timeout: 30_000 });
  await page.context().storageState({ path: authFile });
});

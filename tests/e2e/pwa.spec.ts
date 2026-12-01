import { expect, test } from "@playwright/test";

test("manifest is valid and its icons resolve", async ({ request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.status()).toBe(200);
  const manifest = await res.json();
  expect(manifest.name).toBe("PULSE");
  expect(manifest.icons.length).toBeGreaterThan(0);
  for (const icon of manifest.icons as { src: string }[]) {
    const iconRes = await request.get(icon.src);
    expect(iconRes.status(), icon.src).toBe(200);
  }
});

test("service worker script is served as JavaScript", async ({ request }) => {
  const res = await request.get("/sw.js");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toMatch(/javascript/);
});

test("a Pulse document can request microphone access for Tempo", async ({ request }) => {
  // The Tempo launcher can open from inside any signed-in page without a page navigation.
  const res = await request.get("/login");
  expect(res.ok()).toBe(true);
  expect(res.headers()["permissions-policy"]?.split(",").map((entry) => entry.trim())).toContain("microphone=(self)");
});

test("offline page renders without auth", async ({ page }) => {
  await page.goto("/offline");
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("manifest starts the installed app on Today in standalone mode", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.start_url).toBe("/today");
  expect(manifest.display).toBe("standalone");
  const purposes = (manifest.icons as { sizes: string; purpose?: string }[]).map((i) => `${i.sizes}:${i.purpose ?? "any"}`);
  expect(purposes).toEqual(expect.arrayContaining(["192x192:any", "512x512:any", "512x512:maskable"]));
  for (const icon of manifest.icons as { src: string; type: string }[]) {
    const res = await request.get(icon.src);
    expect(res.status(), icon.src).toBe(200);
    expect(res.headers()["content-type"], icon.src).toContain(icon.type);
  }
});

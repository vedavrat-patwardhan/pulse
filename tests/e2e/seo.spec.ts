import { expect, test } from "@playwright/test";

test.describe("public SEO and branding", () => {
  test("login page has the brand title, description and social tags", async ({ page }) => {
    await page.goto("/login");
    await expect(page).toHaveTitle("Sign in · PULSE");

    const meta = (selector: string) => page.locator(selector).first().getAttribute("content");
    expect(await meta('meta[name="description"]')).toMatch(/health and performance/i);
    expect(await meta('meta[name="application-name"]')).toBe("PULSE");
    expect(await meta('meta[property="og:site_name"]')).toBe("PULSE");
    expect(await meta('meta[property="og:type"]')).toBe("website");
    expect(await meta('meta[property="og:locale"]')).toBe("en_IN");
    expect(await meta('meta[property="og:title"]')).toBe("PULSE — Your health. Your rhythm.");
    expect(await meta('meta[property="og:image"]')).toMatch(/\/opengraph-image/);
    expect(await meta('meta[name="twitter:card"]')).toBe("summary_large_image");
    expect(await meta('meta[name="twitter:image"]')).toMatch(/\/twitter-image/);
    expect(await meta('meta[name="format-detection"]')).toContain("telephone=no");
  });

  test("login is indexable", async ({ page }) => {
    await page.goto("/login");
    const robots = await page.locator('meta[name="robots"]').first().getAttribute("content");
    expect(robots).toContain("index");
    expect(robots).not.toContain("noindex");
  });

  test("icons point at PULSE, not the framework default", async ({ page, request }) => {
    await page.goto("/login");
    const hrefs = await page.locator('link[rel~="icon"], link[rel="apple-touch-icon"]').evaluateAll((els) =>
      els.map((el) => (el as HTMLLinkElement).getAttribute("href") ?? ""),
    );
    expect(hrefs.some((h) => h.startsWith("/icon.svg"))).toBe(true);
    expect(hrefs.some((h) => h.startsWith("/apple-icon"))).toBe(true);
    for (const href of hrefs) {
      const res = await request.get(href);
      expect(res.status(), href).toBe(200);
    }
    const svg = await (await request.get(hrefs.find((h) => h.startsWith("/icon.svg"))!)).text();
    expect(svg).toContain("#2F5D46");
  });

  test("Open Graph and Twitter images render as PNG", async ({ request }) => {
    for (const path of ["/opengraph-image", "/twitter-image"]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      expect(res.headers()["content-type"], path).toContain("image/png");
    }
  });

  test("robots.txt allows the public pages and blocks the app", async ({ request }) => {
    const res = await request.get("/robots.txt");
    expect(res.status()).toBe(200);
    const text = await res.text();
    expect(text).toContain("Allow: /login");
    for (const path of ["/today", "/plan", "/train", "/nutrition", "/insights", "/me", "/onboarding", "/api", "/auth"]) {
      expect(text, path).toContain(`Disallow: ${path}`);
    }
    expect(text).toMatch(/Sitemap: .+\/sitemap\.xml/);
  });

  test("sitemap lists only public pages", async ({ request }) => {
    const res = await request.get("/sitemap.xml");
    expect(res.status()).toBe(200);
    const xml = await res.text();
    expect(xml).toMatch(/<loc>[^<]*\/login<\/loc>/);
    expect(xml).not.toMatch(/\/(today|plan|train|nutrition|insights|me|onboarding)</);
  });

  test("manifest carries a description", async ({ request }) => {
    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(manifest.description).toContain("Your health. Your rhythm.");
  });

  test("the offline page is not indexable", async ({ page }) => {
    await page.goto("/offline");
    await expect(page).toHaveTitle("Offline · PULSE");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });
});

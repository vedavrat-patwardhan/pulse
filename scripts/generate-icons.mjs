// Renders public/icons/icon.svg to PNGs with the installed Playwright chromium.
// Usage: node scripts/generate-icons.mjs
// The mark sits inside the central 80% safe zone, so one design serves "any" and "maskable".
import { chromium } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const svg = await readFile(`${root}public/icons/icon.svg`, "utf8");

const targets = [
  ["public/icons/icon-192.png", 192],
  ["public/icons/icon-512.png", 512],
  ["public/icons/icon-maskable-512.png", 512],
  ["public/apple-touch-icon.png", 180],
];

const browser = await chromium.launch();
try {
  for (const [file, size] of targets) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(
      `<style>html,body{margin:0;background:#2F5D46}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
    );
    await writeFile(`${root}${file}`, await page.screenshot({ type: "png" }));
    await page.close();
    console.log(`wrote ${file} (${size}x${size})`);
  }
} finally {
  await browser.close();
}

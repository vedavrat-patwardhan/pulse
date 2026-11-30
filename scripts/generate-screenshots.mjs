// Renders the two install-sheet screenshots listed in src/app/manifest.ts with the installed Playwright chromium.
// Static, illustrative mock-ups of the Today screen: no personal data. Usage: node scripts/generate-screenshots.mjs
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

const css = `
  *{box-sizing:border-box;margin:0}
  body{background:#F7F5EF;color:#1F2321;font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
  .brand{display:flex;align-items:center;gap:20px}
  .mark{width:72px;height:72px;border-radius:18px;background:#2F5D46;display:grid;place-items:center}
  .mark svg{width:56px;height:56px}
  .name{font-size:44px;font-weight:700;letter-spacing:.04em}
  .tag{color:#5C645F;font-size:28px;margin-top:6px}
  .card{background:#fff;border:2px solid #E4E0D5;border-radius:36px;padding:36px}
  .label{font-size:24px;letter-spacing:.08em;text-transform:uppercase;color:#5C645F;font-weight:600}
  .big{font-size:84px;font-weight:700;line-height:1;margin-top:12px}
  .row{display:flex;align-items:center;gap:24px;padding:24px 0;border-bottom:2px solid #E4E0D5;font-size:32px}
  .row:last-child{border-bottom:0}
  .time{width:110px;color:#5C645F;font-variant-numeric:tabular-nums}
  .dot{width:20px;height:20px;border-radius:50%;background:#2F5D46}
  .dot.off{background:#fff;border:3px solid #B9B5A8}
  .bar{height:16px;border-radius:8px;background:#E4E0D5;margin-top:24px;overflow:hidden}
  .bar i{display:block;height:100%;background:#2F5D46;border-radius:8px}
  .tabs{display:flex;justify-content:space-around;border-top:2px solid #E4E0D5;background:#F7F5EF;padding:28px 0;font-size:24px;color:#5C645F}
  .tabs b{color:#2F5D46}
`;

const mark = `<span class="mark"><svg viewBox="0 0 512 512"><path d="M132 276 H212 L238 196 L276 346 L304 276 H340" fill="none" stroke="#fff" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/><circle cx="372" cy="276" r="20" fill="#fff"/></svg></span>`;
const brand = `<div class="brand">${mark}<div><div class="name">PULSE</div><div class="tag">Your health. Your rhythm.</div></div></div>`;

const plan = `
  <div class="row"><span class="time">07:00</span><span class="dot"></span>Morning mobility</div>
  <div class="row"><span class="time">08:30</span><span class="dot"></span>Breakfast</div>
  <div class="row"><span class="time">13:00</span><span class="dot off"></span>Lunch</div>
  <div class="row"><span class="time">18:00</span><span class="dot off"></span>Strength session</div>
  <div class="row"><span class="time">22:30</span><span class="dot off"></span>Wind down</div>`;
const water = `<div class="card"><div class="label">Water</div><div class="big">1.5 L</div><div class="bar"><i style="width:62%"></i></div></div>`;
const steps = `<div class="card"><div class="label">Steps</div><div class="big">6,420</div><div class="bar"><i style="width:64%"></i></div></div>`;

const narrow = `<style>${css}body{width:1080px;height:1920px;display:flex;flex-direction:column}
  main{flex:1;padding:80px 48px 0;display:flex;flex-direction:column;gap:40px;zoom:1.3}</style>
  <main>${brand}
    <div class="card"><div class="label">Today</div>${plan}</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:32px">${water}${steps}</div>
  </main>
  <nav class="tabs"><b>Today</b><span>Plan</span><span>Train</span><span>Nutrition</span><span>Insights</span></nav>`;

const wide = `<style>${css}body{width:1920px;height:1080px;display:flex}
  aside{width:360px;border-right:2px solid #E4E0D5;padding:64px 40px;display:flex;flex-direction:column;gap:48px}
  aside nav{display:flex;flex-direction:column;gap:28px;font-size:30px;color:#5C645F}aside nav b{color:#2F5D46}
  main{flex:1;padding:64px;display:grid;grid-template-columns:1.4fr 1fr;gap:40px;align-content:start}</style>
  <aside>${brand}<nav><b>Today</b><span>Plan</span><span>Train</span><span>Nutrition</span><span>Insights</span></nav></aside>
  <main><div class="card" style="grid-row:span 2"><div class="label">Today</div>${plan}</div>${water}${steps}</main>`;

const targets = [
  ["public/screenshots/today-narrow.png", 1080, 1920, narrow],
  ["public/screenshots/today-wide.png", 1920, 1080, wide],
];

await mkdir(`${root}public/screenshots`, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [file, width, height, html] of targets) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.setContent(html);
    await writeFile(`${root}${file}`, await page.screenshot({ type: "png" }));
    await page.close();
    console.log(`wrote ${file} (${width}x${height})`);
  }
} finally {
  await browser.close();
}

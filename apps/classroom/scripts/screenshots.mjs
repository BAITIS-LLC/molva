/**
 * V-queue screenshots: dev server (vite :5190, API proxy → :8787) must be
 * running alongside `npm run demo` in server/classroom. Writes PNGs to
 * ./shots/<name>-<day|night>-<1280|390>.png. Token via DEMO_TOKENS_FILE json.
 *
 *   node scripts/screenshots.mjs [tokens.json] [route] [user]
 */
import { chromium } from "playwright";
import { readFileSync, mkdirSync } from "node:fs";

const tokensFile = process.argv[2] ?? process.env.DEMO_TOKENS_FILE ?? "/tmp/demo-tokens.json";
const onlyRoute = process.argv[3]; const onlyUser = process.argv[4];
const T = JSON.parse(readFileSync(tokensFile, "utf8"));
const ROUTES = [
  { name: "dashboard", hash: "#/dashboard", user: "asha" },
  { name: "catalog", hash: "#/catalog", user: "asha" },
  { name: "course", hash: `#/course/${T.courseId}`, user: "asha" },
  { name: "review", hash: "#/review", user: "asha" },
  { name: "teacher", hash: "#/teacher", user: "teacher" },
  { name: "ui", hash: "#/ui", user: "asha" },
];
const VIEWS = [{ name: "1280", w: 1280, h: 900 }, { name: "390", w: 390, h: 844 }];
const THEMES = [{ name: "day", scheme: "light" }, { name: "night", scheme: "dark" }];
mkdirSync("shots", { recursive: true });
const browser = await chromium.launch();
for (const theme of THEMES) for (const view of VIEWS) {
  const ctx = await browser.newContext({ viewport: { width: view.w, height: view.h }, colorScheme: theme.scheme });
  for (const r of ROUTES) {
    if (onlyRoute && r.name !== onlyRoute) continue;
    if (onlyUser && r.user !== onlyUser) continue;
    const page = await ctx.newPage();
    await page.addInitScript(([k, v]) => localStorage.setItem(k, v), ["saitory_token", T[r.user]]);
    await page.goto(`http://localhost:5190/${r.hash}`, { waitUntil: "networkidle" }).catch(() => {});
    await page.waitForTimeout(1200);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    if (sw > view.w) { console.error(`OVERFLOW ${r.name}-${theme.name}-${view.name}: scrollWidth=${sw} > ${view.w}`); process.exitCode = 1; }
    await page.screenshot({ path: `shots/${r.name}-${theme.name}-${view.name}.png` });
    console.log(`shots/${r.name}-${theme.name}-${view.name}.png`);
    await page.close();
  }
  await ctx.close();
}
await browser.close();

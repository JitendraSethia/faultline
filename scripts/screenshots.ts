import { chromium } from "playwright";
import path from "node:path";
import fs from "node:fs";

/**
 * Captures the screenshots the README links to.
 *
 *   npm run dev          (in one terminal)
 *   npm run screenshots  (in another)
 *
 * Scripted rather than taken by hand so they can be regenerated after a UI
 * change without anyone remembering which five pages to visit, at a fixed
 * viewport so they stay consistent with each other.
 */

const BASE = process.env.SCREENSHOT_BASE_URL ?? "http://localhost:3000";
const OUT = path.join(process.cwd(), "docs", "screenshots");

const SHOTS: { file: string; path: string; waitFor: string; note: string }[] = [
  {
    file: "overview.png",
    path: "/",
    waitFor: "text=is the only plant on earth that makes",
    note: "the headline finding, computed live",
  },
  {
    file: "simulate.png",
    path: "/simulate?kind=facility&id=FAC-YHM-IMN1",
    waitFor: "text=Rupture profile",
    note: "rupture propagating up through the strata",
  },
  {
    file: "simulate-region.png",
    path: "/simulate?kind=region&id=CN-IMN",
    waitFor: "text=Raw materials",
    note: "a region shock, including the materials route",
  },
  {
    file: "risks.png",
    path: "/risks",
    waitFor: "text=findings",
    note: "concentration findings",
  },
  {
    file: "product.png",
    path: "/products/KST-PHX2",
    waitFor: "text=Critical path",
    note: "BOM explosion and critical path",
  },
  {
    file: "part.png",
    path: "/parts/PN-MAG-N52H",
    waitFor: "text=Recovery options",
    note: "sources, ownership and recovery",
  },
];

async function main() {
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1600, height: 1000 },
    deviceScaleFactor: 2,
    // The rupture animation is a one-shot reveal; freezing it means the
    // screenshot shows the finished diagram rather than a half-drawn one.
    reducedMotion: "reduce",
  });

  const page = await context.newPage();
  const failures: string[] = [];

  for (const shot of SHOTS) {
    const url = `${BASE}${shot.path}`;
    process.stdout.write(`${shot.file.padEnd(22)} `);

    try {
      await page.goto(url, { waitUntil: "networkidle", timeout: 60_000 });
      await page.waitForSelector(shot.waitFor, { timeout: 60_000 });
      // Let the fonts settle so the first frame is not a fallback face.
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(OUT, shot.file), fullPage: true });
      console.log(`ok  - ${shot.note}`);
    } catch (error) {
      console.log(`FAILED - ${(error as Error).message.split("\n")[0].slice(0, 120)}`);
      failures.push(shot.file);
      // Capture whatever is on screen anyway; a screenshot of the broken state
      // is more useful for debugging than no screenshot.
      await page.screenshot({ path: path.join(OUT, `FAILED-${shot.file}`), fullPage: true }).catch(() => {});
    }
  }

  // One shot in the dark theme, so the README can show the toggle does something
  // real rather than just asserting it.
  try {
    await page.goto(`${BASE}/simulate?kind=region&id=CN-IMN`, { waitUntil: "networkidle", timeout: 60_000 });
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
    await page.waitForSelector("text=Raw materials", { timeout: 60_000 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT, "simulate-region-dark.png"), fullPage: true });
    console.log("simulate-region-dark.png ok  - the same scenario, dark theme");
  } catch {
    console.log("simulate-region-dark.png FAILED");
  }

  // Mobile, to prove the layout actually holds up rather than claiming it does.
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
  });
  const mobilePage = await mobile.newPage();
  try {
    await mobilePage.goto(`${BASE}/`, { waitUntil: "networkidle", timeout: 60_000 });
    await mobilePage.waitForTimeout(600);
    await mobilePage.screenshot({ path: path.join(OUT, "mobile.png"), fullPage: true });
    console.log("mobile.png            ok  - narrow viewport");
  } catch {
    console.log("mobile.png            FAILED");
  }

  await browser.close();

  if (failures.length) {
    console.log(`\n${failures.length} screenshot(s) failed: ${failures.join(", ")}`);
    process.exitCode = 1;
  } else {
    console.log(`\nAll screenshots written to docs/screenshots/`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

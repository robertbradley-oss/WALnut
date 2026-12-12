import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { root } from "../scripts/toolchain.mjs";

const browserRoot =
  process.env.PLAYWRIGHT_BROWSERS_PATH || resolve(root, ".tools/browsers");
process.env.PLAYWRIGHT_BROWSERS_PATH = browserRoot;
const ffmpeg =
  process.env.FFMPEG ||
  resolve(
    browserRoot,
    readdirSync(browserRoot).find((name) => name.startsWith("ffmpeg-")),
    process.platform === "win32" ? "ffmpeg-win64.exe" : "ffmpeg-linux",
  );
const output = resolve(root, "docs/media/inspector");
mkdirSync(output, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 1080 },
  deviceScaleFactor: 1,
  recordVideo: {
    dir: resolve(root, "work/demo-video"),
    size: { width: 1440, height: 1080 },
  },
});
const page = await context.newPage();
try {
  await page.goto(pathToFileURL(resolve(root, "dist-demo/index.html")).href);
  await page.evaluate(() => document.fonts.ready);
  const begin = Date.now();
  const at = async (seconds) => {
    const remaining = begin + seconds * 1000 - Date.now();
    if (remaining > 0) await page.waitForTimeout(remaining);
  };
  // Clicking through the DOM keeps the viewport where it was put; Playwright's
  // own click scrolls the target into view and would pan the recording.
  const press = (pattern) =>
    page.evaluate((source) => {
      const match = new RegExp(source);
      const button = [...document.querySelectorAll("button")].find((element) =>
        match.test(element.getAttribute("aria-label") || element.textContent),
      );
      if (!button) throw new Error(`No button matching ${source}`);
      button.click();
    }, pattern.source);

  // Follow a real batch into a new leaf and compare it with the original.
  await at(3);
  await press(/^Step 2:/);
  await at(5.5);
  await press(/^Step 3:/);
  await at(7.7);
  await page.screenshot({ path: resolve(output, "split.png") });
  await at(8.7);
  await press(/^Compare steps/);
  await at(10);
  await page.screenshot({ path: resolve(output, "comparison.png") });
  await at(12.4);
  await press(/Moved/);

  // Compare the acknowledged commit with the page images after recovery.
  await at(14.5);
  await press(/A commit survives/);
  await press(/^Step 2:/);
  await at(16.6);
  await press(/^Step 3:/);
  await at(19);
  await press(/^Step 4:/);
  await at(21);
  await press(/^Compare steps/);
  await at(24);
  await page.keyboard.press("Escape");
  await press(/The file catches up/);
  await press(/^Step 2:/);
  await at(26);
  await press(/^Step 3:/);
  await at(28.2);
  await page.locator(".inspect-hex > summary").click();
  await page.locator(".byte-view").scrollIntoViewIfNeeded();
  await page.mouse.move(1, 1);
  await at(32);
} finally {
  await context.close();
  await browser.close();
}
const input = await page.video().path();
execFileSync(
  ffmpeg,
  [
    "-hide_banner",
    "-y",
    "-i",
    input,
    "-ss",
    "1",
    "-t",
    "30",
    "-c:v",
    "libvpx",
    "-b:v",
    "1800k",
    "-an",
    resolve(root, "docs/media/inspector/walnut-demo.webm"),
  ],
  { cwd: root, windowsHide: true, stdio: "inherit" },
);
console.log(
  "Recorded 30 seconds of the actual standalone UI to docs/media/inspector/walnut-demo.webm.",
);

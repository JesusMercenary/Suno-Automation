import { chromium } from "playwright";
import path from "node:path";
import fs from "node:fs";

/**
 * Launches (or re-attaches to) a real, persistent Chrome profile on this
 * machine. Because the profile directory is reused across runs, logging
 * into Suno once is enough — cookies/session persist for future runs,
 * the same way a normal Chrome window would remember you.
 */
export async function openBrowser({
  profileDir = "./chrome-profile",
  headless = false,
} = {}) {
  const resolvedProfileDir = path.resolve(profileDir);
  fs.mkdirSync(resolvedProfileDir, { recursive: true });

  const context = await chromium.launchPersistentContext(resolvedProfileDir, {
    channel: "chrome", // use the real installed Google Chrome, not the bundled Chromium
    headless,
    viewport: { width: 1400, height: 1000 },
    args: ["--disable-blink-features=AutomationControlled"],
  });

  const page = context.pages()[0] ?? (await context.newPage());
  return { context, page };
}

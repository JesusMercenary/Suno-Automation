#!/usr/bin/env node
import "dotenv/config";
import { Command } from "commander";
import fs from "node:fs";
import { openBrowser } from "./browser.js";
import { isLoggedIn, waitForManualLogin, generateSong, waitForCompletion, downloadLatest } from "./suno.js";

const config = {
  profileDir: process.env.CHROME_PROFILE_DIR || "./chrome-profile",
  downloadDir: process.env.DOWNLOAD_DIR || "./downloads",
  headless: (process.env.HEADLESS ?? "false") === "true",
  sunoUrl: process.env.SUNO_URL || "https://suno.com/create",
};

fs.mkdirSync(config.downloadDir, { recursive: true });

const program = new Command();
program
  .name("suno-automation")
  .description("Automate song generation on Suno using your own logged-in Chrome session.");

program
  .command("login")
  .description("Open Chrome and wait for you to log into Suno. Session is saved for future runs.")
  .action(async () => {
    const { context, page } = await openBrowser(config);
    await waitForManualLogin(page, config.sunoUrl);
    await context.close();
  });

program
  .command("generate")
  .description("Generate a new song")
  .option("-d, --description <text>", "Simple mode: describe the song you want")
  .option("-l, --lyrics <text>", "Custom mode: full lyrics")
  .option("-s, --style <text>", "Custom mode: style of music (e.g. 'upbeat pop, female vocals')")
  .option("-t, --title <text>", "Custom mode: song title")
  .option("--instrumental", "No vocals", false)
  .option("--download", "Download the finished track(s) once ready", false)
  .option("--headed", "Force a visible browser window for this run", false)
  .action(async (opts) => {
    if (!opts.description && !opts.lyrics && !opts.style) {
      program.error("Provide --description for simple mode, or --lyrics/--style for custom mode.");
    }

    const { context, page } = await openBrowser({
      ...config,
      headless: opts.headed ? false : config.headless,
    });

    try {
      if (!(await isLoggedIn(page, config.sunoUrl))) {
        console.log("Not logged in yet.");
        await waitForManualLogin(page, config.sunoUrl);
      }

      await generateSong(page, config.sunoUrl, {
        description: opts.description,
        lyrics: opts.lyrics,
        style: opts.style,
        title: opts.title,
        instrumental: opts.instrumental,
      });

      console.log("Waiting for the track(s) to finish rendering...");
      const done = await waitForCompletion(page);
      if (!done) {
        console.log("Timed out waiting for completion — check the browser window; generation may still be running.");
        return;
      }
      console.log("Done.");

      if (opts.download) {
        const saved = await downloadLatest(page, config.downloadDir, { count: 2 });
        console.log(saved.length ? `Saved:\n${saved.join("\n")}` : "Nothing downloaded — check the browser window.");
      }
    } finally {
      if (!opts.download) await context.close();
    }
  });

program
  .command("download")
  .description("Download the most recently generated track(s)")
  .option("-n, --count <number>", "How many recent tracks to download", "2")
  .action(async (opts) => {
    const { context, page } = await openBrowser(config);
    try {
      await page.goto(config.sunoUrl, { waitUntil: "domcontentloaded" });
      const saved = await downloadLatest(page, config.downloadDir, { count: Number(opts.count) });
      console.log(saved.length ? `Saved:\n${saved.join("\n")}` : "Nothing downloaded — check the browser window.");
    } finally {
      await context.close();
    }
  });

program.parseAsync(process.argv);

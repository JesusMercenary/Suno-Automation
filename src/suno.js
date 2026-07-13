/**
 * DOM interactions for suno.com. Suno's frontend changes its markup from
 * time to time, so every lookup here tries several resilient strategies
 * (role + accessible name, placeholder text, etc.) before giving up.
 * If Suno ships a redesign and something stops matching, open DevTools on
 * the failing element and add another candidate locator to the relevant
 * list below.
 */

const CREATE_BUTTON_NAMES = [/^create$/i, /^generate$/i];

async function firstVisible(locators, timeout = 4000) {
  for (const locator of locators) {
    try {
      await locator.first().waitFor({ state: "visible", timeout });
      return locator.first();
    } catch {
      // try the next candidate
    }
  }
  return null;
}

export async function isLoggedIn(page, sunoUrl) {
  await page.goto(sunoUrl, { waitUntil: "domcontentloaded" });
  const signInButton = await firstVisible(
    [page.getByRole("button", { name: /sign in/i }), page.getByText(/sign in/i)],
    3000
  );
  return !signInButton;
}

export async function waitForManualLogin(page, sunoUrl, { timeoutMs = 5 * 60 * 1000 } = {}) {
  console.log("Opening Suno. Please log in manually in the Chrome window that just opened...");
  await page.goto(sunoUrl, { waitUntil: "domcontentloaded" });

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isLoggedIn(page, sunoUrl)) {
      console.log("Logged in. This session will be remembered for future runs.");
      return true;
    }
    await page.waitForTimeout(2000);
  }
  throw new Error("Timed out waiting for manual login.");
}

async function openCustomModeIfNeeded(page, custom) {
  const customToggle = await firstVisible(
    [
      page.getByRole("tab", { name: /custom/i }),
      page.getByRole("switch", { name: /custom/i }),
      page.getByRole("button", { name: /^custom$/i }),
    ],
    2000
  );
  if (!customToggle) return;

  const isPressed = await customToggle.getAttribute("aria-selected").catch(() => null);
  const alreadyOn = isPressed === "true";
  if (custom && !alreadyOn) await customToggle.click();
  if (!custom && alreadyOn) await customToggle.click();
}

async function setInstrumental(page, instrumental) {
  if (!instrumental) return;
  const toggle = await firstVisible(
    [page.getByRole("switch", { name: /instrumental/i }), page.getByText(/instrumental/i)],
    2000
  );
  if (!toggle) return;
  const checked = await toggle.getAttribute("aria-checked").catch(() => null);
  if (checked !== "true") await toggle.click();
}

/**
 * Fills out the create form and clicks Create.
 *
 * Simple mode: pass `description` (what the song should be about/sound like).
 * Custom mode: pass `lyrics`, `style`, and optionally `title`.
 */
export async function generateSong(page, sunoUrl, options) {
  const { description, lyrics, style, title, instrumental = false, custom = Boolean(lyrics || style) } = options;

  await page.goto(sunoUrl, { waitUntil: "domcontentloaded" });
  await openCustomModeIfNeeded(page, custom);
  await setInstrumental(page, instrumental);

  if (custom) {
    if (lyrics) {
      const lyricsBox = await firstVisible([
        page.getByPlaceholder(/write.*lyrics/i),
        page.getByRole("textbox", { name: /lyrics/i }),
      ]);
      if (!lyricsBox) throw new Error("Could not find the lyrics textbox.");
      await lyricsBox.fill(lyrics);
    }
    if (style) {
      const styleBox = await firstVisible([
        page.getByPlaceholder(/style of music/i),
        page.getByRole("textbox", { name: /style/i }),
      ]);
      if (!styleBox) throw new Error("Could not find the style-of-music field.");
      await styleBox.fill(style);
    }
    if (title) {
      const titleBox = await firstVisible([
        page.getByPlaceholder(/title/i),
        page.getByRole("textbox", { name: /title/i }),
      ]);
      if (titleBox) await titleBox.fill(title);
    }
  } else {
    const descriptionBox = await firstVisible([
      page.getByPlaceholder(/describe.*song/i),
      page.getByPlaceholder(/a song about/i),
      page.getByRole("textbox").first(),
    ]);
    if (!descriptionBox) throw new Error("Could not find the song description field.");
    await descriptionBox.fill(description ?? "");
  }

  const createButton = await firstVisible(
    CREATE_BUTTON_NAMES.map((name) => page.getByRole("button", { name }))
  );
  if (!createButton) throw new Error("Could not find the Create button.");
  await createButton.click();

  console.log("Submitted generation request.");
}

/**
 * Polls the workspace/library feed for song rows that finished rendering
 * (Suno shows a spinner/progress state on rows still generating).
 */
export async function waitForCompletion(page, { count = 2, timeoutMs = 4 * 60 * 1000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const rows = page.locator('[data-testid="song-row"], [class*="song-row"], li:has(audio)');
    const total = await rows.count();
    if (total > 0) {
      const stillLoading = await page.getByText(/generating|loading/i).count();
      if (stillLoading === 0 && total >= count) {
        return true;
      }
    }
    await page.waitForTimeout(3000);
  }
  return false;
}

/**
 * Downloads the most recently generated tracks as MP3 files via each
 * song row's "..." menu -> Download -> MP3 Audio.
 */
export async function downloadLatest(page, downloadDir, { count = 2 } = {}) {
  const savedPaths = [];
  const menuButtons = page.locator('[aria-label="More Options"], [aria-label*="menu"], button:has(svg[class*="ellipsis"])');
  const available = Math.min(count, await menuButtons.count());

  for (let i = 0; i < available; i += 1) {
    await menuButtons.nth(i).click();
    const downloadOption = await firstVisible([
      page.getByRole("menuitem", { name: /download/i }),
      page.getByText(/^download$/i),
    ]);
    if (!downloadOption) continue;
    await downloadOption.click();

    const mp3Option = await firstVisible([
      page.getByRole("menuitem", { name: /mp3/i }),
      page.getByText(/mp3 audio/i),
    ]);
    if (mp3Option) {
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        mp3Option.click(),
      ]);
      const savePath = `${downloadDir}/${download.suggestedFilename()}`;
      await download.saveAs(savePath);
      savedPaths.push(savePath);
    }
    await page.keyboard.press("Escape").catch(() => {});
  }

  return savedPaths;
}

# Suno Automation

Drives your **own, already-logged-in** Chrome browser to generate and download
songs on [suno.com](https://suno.com) — the same clicks you'd make by hand,
just scripted. It runs locally on your PC (not in the cloud), because it
needs your real Chrome and your real Suno login session.

This is a personal-use convenience tool. It uses your account through the
normal website, at normal human-ish speed — it does not bypass payment,
scrape other users' data, or attempt to defeat any anti-bot protections.
Please keep usage reasonable and consistent with Suno's terms of service.

## Setup (one time)

1. Install [Node.js 18+](https://nodejs.org) and Google Chrome on your PC.
2. Clone this repo and install dependencies:
   ```bash
   npm install
   npx playwright install-deps chromium   # only needed on Linux
   ```
3. Copy the env file and adjust if you like:
   ```bash
   cp .env.example .env
   ```
4. Log in once. This opens a real Chrome window using a dedicated profile
   folder (`./chrome-profile`) — log into Suno there, then the session is
   remembered for all future runs, no need to log in again:
   ```bash
   npm run login
   ```

## Usage

**Simple mode** (just describe the vibe, Suno writes the lyrics):
```bash
node src/cli.js generate --description "an upbeat 80s synthwave song about driving at night" --download
```

**Custom mode** (you supply lyrics and/or style):
```bash
node src/cli.js generate \
  --lyrics "$(cat lyrics.txt)" \
  --style "acoustic folk, warm male vocals" \
  --title "Roads Home" \
  --download
```

**Instrumental only:**
```bash
node src/cli.js generate --description "lofi study beats" --instrumental --download
```

**Just grab the last couple of tracks you generated on the site:**
```bash
node src/cli.js download --count 2
```

Downloaded MP3s land in `./downloads` by default (configurable via
`DOWNLOAD_DIR` in `.env`).

## How it works

- `src/browser.js` launches your real installed Chrome (`channel: "chrome"`)
  with a persistent profile directory, so cookies/session survive restarts.
- `src/suno.js` contains all the page interactions (filling the prompt,
  clicking Create, polling for completion, downloading finished tracks).
  Every element lookup tries several fallback locators, since Suno's UI
  changes over time.
- `src/cli.js` is the command-line wrapper (`login`, `generate`, `download`).

## If Suno changes their UI and something breaks

Selectors live in `src/suno.js`, grouped by what they're looking for
(lyrics box, style box, Create button, download menu, etc.). Open Chrome
DevTools on the failing element, note its role/placeholder/text, and add it
as another candidate in the relevant locator list — no need to rewrite
anything else.

## Troubleshooting

- **"Not logged in" loop**: run `npm run login` again and make sure you
  fully complete Suno's login flow (including any email/captcha step)
  before it times out (5 minutes).
- **Chrome won't launch / "channel: chrome" error**: make sure Google
  Chrome (not just Chromium) is installed, or change `channel: "chrome"`
  to remove that line in `src/browser.js` to use Playwright's bundled
  Chromium instead.
- **Generation seems to hang**: Suno free-tier queues can be slow;
  increase `timeoutMs` in `waitForCompletion` (in `src/suno.js`) if needed.

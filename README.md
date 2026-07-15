# Suno Automation — MERK: Ghost Protocol

Automation pipeline that turns a written concept album into Suno song
generations. The current album is **MERK: Ghost Protocol** — a 20-track,
~60-minute high-speed trap-drill concept record: a mercenary named Merk,
exotic-car chopper chases, and a spy-thriller AI dispatcher that turns on
him. See [`album/ALBUM.md`](album/ALBUM.md) for the full concept, cast, and
tracklist, and [`album/tracks/`](album/tracks/) for each song's Suno style
prompt and lyrics.

## Layout

```
album/
  ALBUM.md            concept, cast, tracklist
  manifest.json        machine-readable source of truth (style + lyrics per track)
  tracks/*.md           one rendered doc per track (generated from manifest.json)
scripts/
  generate_album.py     submits every track in manifest.json to a Suno API proxy
  render_track_docs.py  regenerates album/tracks/*.md from manifest.json
  requirements.txt
.github/workflows/suno.yml   CI job that runs generate_album.py
```

## How generation works

Suno has no official public API, so `generate_album.py` talks to a
self-hosted proxy that replays an authenticated Suno session — e.g.
[gcui-art/suno-api](https://github.com/gcui-art/suno-api). Deploy that proxy
somewhere reachable (a small VM, Fly.io, Railway, etc.), then point this
repo at it.

### Required secrets / env vars

| Name | Purpose |
|---|---|
| `SUNO_API_BASE_URL` | Base URL of your running suno-api proxy (e.g. `https://your-proxy.example.com`) |
| `SUNO_COOKIE` | Suno session cookie, if your proxy expects it passed through per-request |
| `SUNO_MODEL` | Optional model/version tag (e.g. `chirp-v4`) |

Set these as **repository secrets** (Settings → Secrets and variables →
Actions) so the `suno.yml` workflow can use them, or export them locally.

### Run locally

```bash
pip install -r scripts/requirements.txt
export SUNO_API_BASE_URL=http://localhost:3000
export SUNO_COOKIE="..."          # if your proxy needs it

python3 scripts/generate_album.py --dry-run        # preview, no network calls
python3 scripts/generate_album.py --only 01 07 20  # generate a few tracks
python3 scripts/generate_album.py                  # generate the whole album
```

Generated audio, cover art, and a resumable `generation_state.json` land in
`output/` (gitignored). Re-running the script skips tracks already marked
complete; pass `--force` to regenerate them.

### Run in CI

The `Suno Automation` workflow (`.github/workflows/suno.yml`) runs on pushes
that touch `album/manifest.json` or `scripts/generate_album.py`, and can
also be triggered manually via **Actions → Suno Automation → Run workflow**
(optionally scoping to specific tracks with the `only` input). Generated
files are uploaded as a build artifact named `merk-ghost-protocol`.

## Editing the album

`album/manifest.json` is the single source of truth for style prompts and
lyrics. After editing it, regenerate the human-readable per-track docs:

```bash
python3 scripts/render_track_docs.py
```

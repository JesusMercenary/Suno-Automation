#!/usr/bin/env python3
"""Drive Suno song generation for album/manifest.json.

Talks to a self-hosted suno-api proxy (https://github.com/gcui-art/suno-api
or compatible) that exposes:

  POST {base_url}/api/custom_generate   -> submit a custom-mode generation
  GET  {base_url}/api/get?ids=<id,...>  -> poll status / fetch audio_url

Suno itself has no official public API; the proxy re-uses an authenticated
browser session cookie. Configure it with the environment variables below,
point SUNO_API_BASE_URL at your running proxy instance, and this script
will submit every track in the manifest, poll until each clip renders, and
download the resulting audio + cover art.

Environment variables:
  SUNO_API_BASE_URL   Base URL of the suno-api proxy (default: http://localhost:3000)
  SUNO_COOKIE         Session cookie for the proxy, if it requires one to be
                       passed through rather than configured on its own end.
  SUNO_MODEL          Model version tag to request, e.g. "chirp-v4" (optional,
                       forwarded as-is if set).

Usage:
  python3 scripts/generate_album.py                # generate every track
  python3 scripts/generate_album.py --only 01 07    # generate tracks 1 and 7
  python3 scripts/generate_album.py --dry-run       # print requests, call nothing
  python3 scripts/generate_album.py --force         # regenerate even if already done
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path
from typing import Any

import requests

ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "album" / "manifest.json"
OUTPUT_DIR = ROOT / "output"
STATE_PATH = OUTPUT_DIR / "generation_state.json"

POLL_INTERVAL_SEC = 10
POLL_TIMEOUT_SEC = 8 * 60


def load_manifest() -> dict[str, Any]:
    return json.loads(MANIFEST_PATH.read_text())


def load_state() -> dict[str, Any]:
    if STATE_PATH.exists():
        return json.loads(STATE_PATH.read_text())
    return {}


def save_state(state: dict[str, Any]) -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    STATE_PATH.write_text(json.dumps(state, indent=2))


class SunoClient:
    def __init__(self, base_url: str, cookie: str | None, model: str | None):
        self.base_url = base_url.rstrip("/")
        self.session = requests.Session()
        headers = {"Content-Type": "application/json"}
        if cookie:
            headers["Cookie"] = cookie
        self.session.headers.update(headers)
        self.model = model

    def submit(self, style: str, lyrics: str, title: str) -> list[str]:
        payload: dict[str, Any] = {
            "prompt": lyrics,
            "tags": style,
            "title": title,
            "make_instrumental": False,
            "wait_audio": False,
        }
        if self.model:
            payload["mv"] = self.model
        resp = self.session.post(f"{self.base_url}/api/custom_generate", json=payload, timeout=60)
        resp.raise_for_status()
        data = resp.json()
        return [clip["id"] for clip in data]

    def poll(self, clip_ids: list[str]) -> list[dict[str, Any]]:
        ids_param = ",".join(clip_ids)
        resp = self.session.get(f"{self.base_url}/api/get", params={"ids": ids_param}, timeout=30)
        resp.raise_for_status()
        return resp.json()

    def wait_for_clips(self, clip_ids: list[str]) -> list[dict[str, Any]]:
        deadline = time.monotonic() + POLL_TIMEOUT_SEC
        while time.monotonic() < deadline:
            clips = self.poll(clip_ids)
            if all(c.get("status") == "complete" for c in clips):
                return clips
            if any(c.get("status") == "error" for c in clips):
                raise RuntimeError(f"Suno reported an error for clips {clip_ids}: {clips}")
            time.sleep(POLL_INTERVAL_SEC)
        raise TimeoutError(f"Timed out waiting for clips {clip_ids}")


def download(url: str, dest: Path) -> None:
    resp = requests.get(url, timeout=120)
    resp.raise_for_status()
    dest.write_bytes(resp.content)


def generate_track(client: SunoClient, track: dict[str, Any], track_dir: Path) -> dict[str, Any]:
    track_dir.mkdir(parents=True, exist_ok=True)
    clip_ids = client.submit(style=track["style"], lyrics=track["lyrics"], title=track["title"])
    clips = client.wait_for_clips(clip_ids)

    saved = []
    for i, clip in enumerate(clips, start=1):
        audio_path = track_dir / f"take{i}.mp3"
        cover_path = track_dir / f"take{i}.jpg"
        if clip.get("audio_url"):
            download(clip["audio_url"], audio_path)
        if clip.get("image_url"):
            download(clip["image_url"], cover_path)
        saved.append({"clip_id": clip.get("id"), "audio": str(audio_path), "cover": str(cover_path)})

    return {"clip_ids": clip_ids, "takes": saved}


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--only", nargs="*", default=None, help="Track number(s) or id prefix(es) to generate, e.g. 01 07")
    parser.add_argument("--dry-run", action="store_true", help="Print what would be submitted without calling the API")
    parser.add_argument("--force", action="store_true", help="Regenerate tracks even if already marked complete in state file")
    return parser.parse_args(argv)


def main(argv: list[str]) -> int:
    args = parse_args(argv)
    manifest = load_manifest()
    state = load_state()

    tracks = manifest["tracks"]
    if args.only:
        wanted = {o.zfill(2) if o.isdigit() else o for o in args.only}
        tracks = [t for t in tracks if f"{t['number']:02d}" in wanted or t["id"] in wanted]
        if not tracks:
            print(f"No tracks matched --only {args.only}", file=sys.stderr)
            return 1

    if args.dry_run:
        for t in tracks:
            print(f"[dry-run] would submit #{t['number']:02d} {t['title']!r} "
                  f"(style={len(t['style'])} chars, lyrics={len(t['lyrics'])} chars)")
        return 0

    base_url = os.environ.get("SUNO_API_BASE_URL", "http://localhost:3000")
    cookie = os.environ.get("SUNO_COOKIE")
    model = os.environ.get("SUNO_MODEL")
    client = SunoClient(base_url=base_url, cookie=cookie, model=model)

    for t in tracks:
        if not args.force and state.get(t["id"], {}).get("status") == "complete":
            print(f"skip #{t['number']:02d} {t['title']} (already generated, use --force to redo)")
            continue

        print(f"generating #{t['number']:02d} {t['title']} ...")
        track_dir = OUTPUT_DIR / t["id"]
        try:
            result = generate_track(client, t, track_dir)
        except Exception as exc:  # noqa: BLE001 - surface and keep going with the rest of the album
            print(f"  FAILED: {exc}", file=sys.stderr)
            state[t["id"]] = {"status": "error", "error": str(exc)}
            save_state(state)
            continue

        state[t["id"]] = {"status": "complete", **result}
        save_state(state)
        print(f"  done -> {track_dir}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

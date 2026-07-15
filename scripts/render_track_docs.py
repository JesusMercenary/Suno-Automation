#!/usr/bin/env python3
"""Render album/manifest.json into one human-readable Markdown file per track.

Usage: python3 scripts/render_track_docs.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "album" / "manifest.json"
OUT_DIR = ROOT / "album" / "tracks"


def render(track: dict, persona: dict) -> str:
    features = ", ".join(track["features"]) or "—"
    lines = [
        f"# {track['number']:02d} — {track['title']}",
        "",
        f"**Act:** {track['act']}  ",
        f"**Features:** {features}  ",
        f"**Target runtime:** {track['duration_target_sec'] // 60}:{track['duration_target_sec'] % 60:02d}",
        "",
        "## Suno style prompt",
        "",
        f"```\n{track['style']}\n```",
        "",
        "## Lyrics",
        "",
        "```",
        track["lyrics"],
        "```",
        "",
    ]
    return "\n".join(lines)


def main() -> None:
    data = json.loads(MANIFEST.read_text())
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for track in data["tracks"]:
        out_path = OUT_DIR / f"{track['id']}.md"
        out_path.write_text(render(track, data["persona"]))
        print(f"wrote {out_path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()

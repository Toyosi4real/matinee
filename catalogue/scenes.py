"""Collects the subtitles of every film that has them into data/scenes.json, so a film can be found by a line somebody says in it.

One language per film (English when there is one). One request at a time, with a pause, and every answer is kept in .cache.
"""
from __future__ import annotations

import hashlib, json, re, sys, time, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).parent.parent
CACHE = Path(__file__).parent / ".cache" / "vtt"
AGENT = "matinee-catalogue/1.0 (open source film catalogue)"
TIME = re.compile(r"(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{3})\s+-->")
TAG = re.compile(r"<[^>]+>|\{[^}]+\}")


def vtt(url: str) -> str:
    file = CACHE / (hashlib.sha256(url.encode()).hexdigest()[:32] + ".vtt")
    if file.exists():
        return file.read_text()
    if "--cached" in sys.argv:  # build from what has been downloaded so far
        return ""
    text = ""
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=40) as r:
                text = r.read().decode("utf-8", "replace")
            break
        except urllib.error.HTTPError as e:
            if e.code != 429 and e.code < 500:
                break
            time.sleep(min(120.0, float(e.headers.get("Retry-After") or 15 * (attempt + 1))))
        except (urllib.error.URLError, TimeoutError):
            time.sleep(5 * (attempt + 1))
    time.sleep(1.5)
    if text.lstrip().startswith("WEBVTT"):
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(text)
    return text


def lines(text: str) -> list[list]:
    out: list[list] = []
    at, said = None, []
    for row in text.splitlines() + [""]:
        m = TIME.search(row)
        if m:
            at, said = int(m[1] or 0) * 3600 + int(m[2]) * 60 + int(m[3]), []
        elif row.strip() and at is not None:
            said.append(TAG.sub("", row).strip())
        elif at is not None:
            line = " ".join(" ".join(said).split())
            if 1 < len(line) <= 300 and not (out and out[-1][1] == line):
                out.append([at, line])
            at = None
    return out


def main() -> None:
    films = json.loads((ROOT / "data/films.json").read_text())
    scenes = {}
    for film in (reversed(films) if "--reverse" in sys.argv else films):
        tracks = film["video"].get("subtitles") or []
        if not tracks:
            continue
        track = next((t for t in tracks if t["lang"] == "en"), tracks[0])
        found = lines(vtt(track["src"]))
        if len(found) >= 3:
            scenes[film["id"]] = {"lang": track["lang"], "lines": found}
            print(len(scenes), film["title"], len(found), flush=True)
    if "--reverse" in sys.argv:  # a helper run only fills the cache
        return
    (ROOT / "data/scenes.json").write_text(json.dumps(scenes, ensure_ascii=False, separators=(",", ":")))
    print("Done.", len(scenes), "films,", sum(len(s["lines"]) for s in scenes.values()), "lines")


if __name__ == "__main__":
    main()

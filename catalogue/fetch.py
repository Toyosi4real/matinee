"""Polite, cached downloads. Every answer is kept in .cache, so a second run asks the internet for nothing."""
from __future__ import annotations

import gzip, hashlib, json, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

CACHE = Path(__file__).parent / ".cache"
AGENT = "matinee-catalogue/1.0 (open source film catalogue)"


def get(url: str, params: dict | None = None):
    if params:
        url += "?" + urllib.parse.urlencode(params)
    file = CACHE / "http" / (hashlib.sha256(url.encode()).hexdigest()[:32] + ".json.gz")
    if file.exists():
        return json.loads(gzip.decompress(file.read_bytes()))
    request = urllib.request.Request(url, headers={"User-Agent": AGENT, "Accept": "application/json", "Accept-Encoding": "gzip"})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(request, timeout=60) as r:
                body = r.read()
                if r.headers.get("Content-Encoding") == "gzip":
                    body = gzip.decompress(body)
            answer = json.loads(body)
            if isinstance(answer, dict) and "error" in answer:  # Wikimedia reports overload inside a normal answer
                raise ConnectionError(answer["error"])
            break
        except urllib.error.HTTPError as e:
            if e.code == 404:
                answer = None
                break
            if attempt == 4 or e.code == 414:  # an address that is too long stays too long
                raise
            time.sleep(float(e.headers.get("Retry-After") or 2 ** attempt))
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, ConnectionError):
            if attempt == 4:
                raise
            time.sleep(2 ** attempt)
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_bytes(gzip.compress(json.dumps(answer).encode()))
    return answer


def every(work, items, at_once: int = 4) -> list:
    with ThreadPoolExecutor(at_once) as pool:
        return list(pool.map(work, items))


def batches(items: list, size: int = 50) -> list[list]:
    return [items[i:i + size] for i in range(0, len(items), size)]


def sparql(name: str, query: str) -> list[dict]:
    file = CACHE / f"{name}.json"
    if not file.exists():
        file.parent.mkdir(parents=True, exist_ok=True)
        url = "https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"query": query})
        request = urllib.request.Request(url, headers={"User-Agent": AGENT, "Accept": "application/sparql-results+json"})
        with urllib.request.urlopen(request, timeout=90) as r:
            file.write_bytes(r.read())
    return [{k: v["value"] for k, v in row.items()} for row in json.loads(file.read_text())["results"]["bindings"]]


def entities(ids: list[str], props: str) -> dict:
    def load(some):
        return get("https://www.wikidata.org/w/api.php", {"action": "wbgetentities", "format": "json", "ids": "|".join(some), "props": props, "languages": "en|mul", "sitefilter": "enwiki"})["entities"]
    return {k: v for part in every(load, batches(ids), 3) for k, v in part.items()}

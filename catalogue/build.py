"""Builds data/films.json: every film here plays in full and is free to show.

A film is accepted only if Wikimedia Commons hosts it, because Commons reviews the copyright of each file.
Film facts: Wikidata (CC0). Summaries: Wikipedia (CC BY-SA 4.0), American ones through the
wikipedia-movie-data project (MIT).  Usage: python3 catalogue/build.py
"""
from __future__ import annotations

import html, json, re, urllib.error, urllib.parse, urllib.request
from collections import Counter
from pathlib import Path

from fetch import AGENT, CACHE, batches, entities, every, get, sparql
from tree import classify, moods, write

ROOT = Path(__file__).parent.parent
FILM = {"Q11424", "Q24862", "Q226730", "Q202866", "Q506240", "Q17517379", "Q29168811", "Q20650540", "Q93204", "Q917641"}
NEVER = {"Q185529"}  # pornographic film
PROPAGANDA = "Q1935609"
SOURCES = {
    "commons": "SELECT DISTINCT ?f ?video ?links WHERE { ?f wdt:P10 ?video; wdt:P31 ?t; wikibase:sitelinks ?links. VALUES ?t { %s } }" % " ".join("wd:" + x for x in sorted(FILM)),
}
COUNTRY = {"Kingdom of Italy": "Italy", "Weimarer Republik": "Germany", "Weimar Republic": "Germany", "Nazi Germany": "Germany", "German Empire": "Germany", "German Reich": "Germany", "East Germany": "Germany", "West Germany": "Germany", "Russian Empire": "Russia", "Russian Soviet Federative Socialist Republic": "Soviet Union", "British Raj": "India", "Dominion of India": "India", "Republic of China": "China", "People's Republic of China": "China", "Empire of Japan": "Japan", "Occupied Japan": "Japan", "Pahlavi Iran": "Iran", "Imperial State of Iran": "Iran", "French Third Republic": "France", "United Kingdom of Great Britain and Ireland": "United Kingdom", "Austria-Hungary": "Austria", "Czechoslovak Socialist Republic": "Czechoslovakia", "Second Polish Republic": "Poland", "Kingdom of the Netherlands": "Netherlands"}
LANGUAGE = {"American English": "English", "British English": "English", "Mandarin": "Chinese", "Standard Chinese": "Chinese", "Standard Mandarin": "Chinese", "Bangla": "Bengali"}


def claims(entity: dict, prop: str) -> list:
    found = [c for c in entity.get("claims", {}).get(prop, []) if c["mainsnak"].get("datavalue") and c["rank"] != "deprecated"]
    best = [c for c in found if c["rank"] == "preferred"]
    return [c["mainsnak"]["datavalue"]["value"] for c in best or found]


def refs(entity: dict, prop: str) -> list[str]:
    return [v["id"] for v in claims(entity, prop) if isinstance(v, dict) and "id" in v]


def year_of(entity: dict) -> int | None:
    years = [int(v["time"][1:5]) for v in claims(entity, "P577") if v["time"][0] == "+" and v["precision"] >= 9]
    return min(years) if years else None


def names(ids: set[str]) -> dict[str, str]:
    """English names, asked for in a few large questions instead of thousands of small ones."""
    file = CACHE / "names.json"
    known = json.loads(file.read_text()) if file.exists() else {}
    for some in batches(sorted(ids - known.keys()), 1500):
        query = 'SELECT ?i ?l (LANG(?l) AS ?g) WHERE { VALUES ?i { %s } ?i rdfs:label ?l. FILTER(LANG(?l) IN ("en", "mul")) }' % " ".join("wd:" + i for i in some)
        request = urllib.request.Request("https://query.wikidata.org/sparql", data=urllib.parse.urlencode({"query": query}).encode(), headers={"User-Agent": AGENT, "Accept": "application/sparql-results+json"})
        with urllib.request.urlopen(request, timeout=90) as r:
            rows = json.load(r)["results"]["bindings"]
        known.update({i: "" for i in some})
        for row in sorted(rows, key=lambda x: x["g"]["value"] == "en"):
            known[row["i"]["value"].rsplit("/", 1)[1]] = row["l"]["value"]
        file.write_text(json.dumps(known))
    return known


def file_info(files: list[str], prop: str, extra: dict) -> dict[str, dict]:
    def load(some):
        try:
            return ask(some)
        except urllib.error.HTTPError as e:
            if e.code != 414 or len(some) < 2:
                raise
            half = len(some) // 2  # long titles in other alphabets can make the address too long
            return {**load(some[:half]), **load(some[half:])}

    def ask(some):
        answer = get("https://commons.wikimedia.org/w/api.php", {"action": "query", "format": "json", "formatversion": "2", "maxlag": "5", "titles": "|".join("File:" + f for f in some), "prop": prop, **extra})["query"]
        back = {n["to"]: n["from"] for n in answer.get("normalized", [])}
        return {back.get(p["title"], p["title"])[5:]: p[prop][0] for p in answer["pages"] if p.get(prop)}
    return {k: v for part in every(load, batches(sorted(files)), 1) for k, v in part.items()}


def plain(text: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", text or ""))).strip()


def summaries(titles: list[str]) -> dict[str, str]:
    file = CACHE / "wikipedia-movies.json"
    if not file.exists():
        urllib.request.urlretrieve("https://raw.githubusercontent.com/prust/wikipedia-movie-data/master/movies.json", file)
    ready = {urllib.parse.unquote(m["href"]).replace("_", " "): (m["extract"], m["genres"]) for m in json.loads(file.read_text()) if m.get("href") and m.get("extract")}
    found = {t: ready[t] for t in titles if t in ready}
    def load(some):
        answer = get("https://en.wikipedia.org/w/api.php", {"action": "query", "format": "json", "formatversion": "2", "maxlag": "5", "titles": "|".join(some), "prop": "extracts", "exintro": 1, "explaintext": 1, "exlimit": 20, "redirects": 1})["query"]
        back = {n["to"]: n["from"] for k in ("redirects", "normalized") for n in answer.get(k, [])}
        return {back.get(p["title"], p["title"]): (p.get("extract", ""), []) for p in answer["pages"]}
    for part in every(load, batches([t for t in titles if t not in found], 20), 1):
        found.update(part)
    return found


def main() -> None:
    links = {r["f"].rsplit("/", 1)[1]: int(r["links"]) for n in ("commons",) for r in sparql(n, SOURCES[n])}
    ids = sorted(CACHE_IDS(links), key=lambda i: int(i[1:]))
    all_ = entities(ids, "claims|labels|descriptions|sitelinks")
    films = {}
    for id_, e in all_.items():
        genre = set(refs(e, "P136")) | set(refs(e, "P31"))
        title = (e.get("labels", {}).get("en") or e.get("labels", {}).get("mul") or {}).get("value")
        year = year_of(e)
        if not (set(refs(e, "P31")) & FILM and claims(e, "P10") and title and year) or genre & NEVER:
            continue
        if PROPAGANDA in genre and 1933 <= year <= 1945 and set(refs(e, "P495")) & {"Q7318", "Q183", "Q1206012"}:
            continue  # films made to spread Nazi ideology
        films[id_] = e
    print(len(films), "films with a video on Commons")

    video = file_info([claims(e, "P10")[0] for e in films.values()], "videoinfo", {"viprop": "url|size|mime|derivatives|extmetadata|timedtext", "viextmetadatafilter": "LicenseShortName|LicenseUrl"})
    print(len(video), "videos checked")
    art = {i: (claims(e, "P3383") or claims(e, "P18") or [None])[0] for i, e in films.items()}
    picture = file_info(sorted({a for a in art.values() if a}), "imageinfo", {"iiprop": "url|size|mime|extmetadata", "iiextmetadatafilter": "LicenseShortName|Artist", "iiurlwidth": 500})
    print(len(picture), "pictures checked")
    used = {x for e in films.values() for p in ("P136", "P31", "P495", "P364", "P272", "P57", "P161", "P58", "P86", "P921", "P840", "P144", "P135") for x in refs(e, p)}
    name = names(used)
    wiki = {i: e["sitelinks"]["enwiki"]["title"] for i, e in films.items() if "enwiki" in e.get("sitelinks", {})}
    text = summaries(sorted(set(wiki.values())))
    print(len(text), "summaries")

    out, dropped = [], Counter()
    for id_, e in films.items():
        file = claims(e, "P10")[0]
        v = video.get(file)
        if not v or not v.get("duration"):
            dropped["no playable video"] += 1
            continue
        licence = v.get("extmetadata", {}).get("LicenseShortName", {}).get("value", "")
        if not re.search(r"public domain|^pd|cc|creative commons|no restrictions|attribution", licence, re.I):
            dropped["unclear licence: " + (licence or "none")] += 1
            continue
        minutes = v["duration"] / 60
        planned = [float(x["amount"]) for x in claims(e, "P2047") if x["unit"].endswith("Q7727")]
        if planned and minutes < min(planned) * 0.6 and min(planned) - minutes > 4:
            dropped["only a clip"] += 1
            continue
        sizes = []
        for d in v.get("derivatives", []):
            m = re.search(r"\.(\d+)p\.(vp9\.webm|webm|mpeg4\.mov|mp4)", d["src"])
            if m and "webm" in d["src"]:
                sizes.append((int(m[1]), d["src"].split("?")[0]))
        sizes = sorted({q: s for q, s in sorted(sizes, key=lambda x: "vp9" in x[1])}.items())
        original = v["url"].split("?")[0]
        if not sizes and not original.endswith(".webm"):
            dropped["no browser format"] += 1
            continue
        say = lambda prop: list(dict.fromkeys(filter(None, (name.get(x) for x in refs(e, prop)))))
        summary, extra = text.get(wiki.get(id_, ""), ("", []))
        summary = plain(summary)
        # Wikipedia's opening line names the kind of film: "is a 1922 German silent Expressionist vampire film".
        opening = re.search(r"\b(?:is|was) an? ([^.;()]{3,140}?)\bfilms?\b", summary[:400])
        genre_names = say("P136") + say("P31") + say("P135") + extra + ([opening[1]] if opening else [])
        main_, sub = classify(genre_names, say("P921") + say("P840") + say("P57") + say("P272"), summary)
        if not main_ and (year_of(e) <= 1905 and minutes <= 4 or re.search(r"\b(actuality|newsreel|documentar\w+|footage of)\b", summary[:400], re.I)):
            main_, sub = ["documentary"], (["first-films"] if year_of(e) <= 1905 else [])
        silent = "silent film" in " ".join(genre_names).lower() or year_of(e) < 1927
        p = picture.get(art[id_] or "")
        has_poster = bool(claims(e, "P3383"))
        tmdb = [x for x in claims(e, "P4947") if isinstance(x, str) and x.isdigit()]
        directors = say("P57")
        out.append({
            "id": id_, "title": (e["labels"].get("en") or e["labels"].get("mul"))["value"], "year": year_of(e), "minutes": max(1, round(minutes)),
            "genres": main_, "branches": sub, "moods": moods(sub),
            "countries": list(dict.fromkeys(COUNTRY.get(c, c) for c in say("P495"))), "languages": [] if silent else list(dict.fromkeys(LANGUAGE.get(c, c) for c in say("P364"))),
            "silent": silent, "colour": bool({"color", "Technicolor"} & set(name.get(x, "") for x in refs(e, "P462"))) and "black-and-white" not in [name.get(x) for x in refs(e, "P462")],
            "directors": directors, "cast": say("P161")[:14], "writers": say("P58")[:4], "music": say("P86")[:3], "studios": say("P272")[:3], "basedOn": say("P144")[:2], "places": say("P840")[:4],
            "note": "Made as propaganda. It is here as a historical record." if PROPAGANDA in refs(e, "P136") else "",
            "fame": links.get(id_, 0), "tmdb": int(tmdb[0]) if tmdb else None, "wikipedia": wiki.get(id_),
            "summary": summary[:900].rsplit(". ", 1)[0].rstrip(".") + "." if len(summary) > 900 else summary or (e.get("descriptions", {}).get("en", {}).get("value", "")),
            "video": {"file": file, "original": original if original.endswith(".webm") else None, "sizes": sizes, "height": v["height"], "width": v["width"], "seconds": round(v["duration"]), "licence": licence,
                      "subtitles": [{"lang": t["srclang"], "label": t.get("label") or t["srclang"], "src": t["src"]} for t in v.get("timedtext", []) if t.get("type", "").startswith("text/vtt")]},
            "art": {"file": art[id_], "w": p["width"], "h": p["height"], "poster": has_poster, "url": p.get("thumburl") or p["url"]} if p and p["mime"] in ("image/jpeg", "image/png", "image/webp") else None,
        })
    out.sort(key=lambda f: (-f["fame"], f["title"]))
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data/films.json").write_text("[\n" + ",\n".join(json.dumps(f, ensure_ascii=False, separators=(",", ":")) for f in out) + "\n]\n")
    write(ROOT / "data/tree.json")
    print(len(out), "films written.", "Left out:", dict(dropped.most_common(12)))


def CACHE_IDS(links: dict[str, int]) -> list[str]:
    # The first build also looked at Archive.org films. Reusing the same batches keeps its downloads useful.
    file = CACHE / "ids.json"
    return json.loads(file.read_text()) if file.exists() else [i for i in links if links[i] >= 2]


if __name__ == "__main__":
    main()

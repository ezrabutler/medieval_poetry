#!/usr/bin/env python3
"""Import the public-domain dump using dates and collections from its source."""

import csv
import html
from html.parser import HTMLParser
import io
import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

RELEASE = "2026-03"
CATALOGUE = f"https://github.com/projectbenyehuda/public_domain_dump/releases/download/{RELEASE}/pseudocatalogue.csv"
ROOT = Path(__file__).resolve().parent.parent


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "MedievalPoetryArchive/1.0"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code != 429 and error.code < 500:
                raise
            if attempt == 3:
                raise
            print(f"Source request failed ({error}); retrying", file=sys.stderr, flush=True)
        except urllib.error.URLError as error:
            if attempt == 3:
                raise
            print(f"Source request failed ({error}); retrying", file=sys.stderr, flush=True)
        time.sleep(5 * (2 ** attempt))


def normalize_name(value):
    return "".join(c for c in unicodedata.normalize("NFD", value)
                   if not unicodedata.combining(c) and c not in "\u200e\u200f\u202a\u202b\u202c").strip()


def clean_text(text, work_id):
    footer = (
        "את הטקסט[ים] לעיל הפיקו מתנדבי פרויקט בן־יהודה באינטרנט.  "
        f"הכל זמין תמיד בכתובת הבאה:https://benyehuda.org/read/{work_id}"
    )
    text = text.strip()
    if text.endswith(footer):
        text = text[:-len(footer)].rstrip()
    return text


class AuthorPage(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.divs = []
        self.collections = []
        self.works = {}
        self.capture_title = False
        self.capture_years = False
        self.title_parts = []
        self.years = ""

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        classes = attrs.get("class", "").split()
        if tag == "div":
            is_collection = "cwrapper" in classes
            self.divs.append(is_collection)
            if is_collection:
                self.collections.append("")
            if "author-page-top-years" in classes and not self.years:
                self.capture_years = True
        if tag == "span" and "ctitle_only" in classes and self.collections:
            self.capture_title = True
            self.title_parts = []
        if tag == "span" and "sorting-metadata" in classes and attrs.get("data-mid"):
            work = attrs["data-mid"]
            names = [name for name in self.collections if name]
            self.works.setdefault(work, set()).update(names)

    def handle_endtag(self, tag):
        if tag == "span" and self.capture_title:
            self.collections[-1] = "".join(self.title_parts).strip()
            self.capture_title = False
        if tag == "div":
            self.capture_years = False
            if self.divs and self.divs.pop():
                self.collections.pop()

    def handle_data(self, data):
        if self.capture_title:
            self.title_parts.append(data)
        if self.capture_years:
            self.years += data


def parse_author(page):
    parser = AuthorPage()
    parser.feed(page)
    years = re.sub(r"[\u200e\u200f\u202a\u202b\u202c\s]", "", html.unescape(parser.years))
    match = re.fullmatch(r"\((\d{0,4})-(\d{3,4})\)", years)
    death = int(match.group(2)) if match else None
    name = re.search(
        r'<div class="author-name-years">\s*<div class="headline-1-v02">\s*([^<]+)',
        page,
    )
    return parser, death, html.unescape(name.group(1).strip()) if name else None


def main():
    if len(sys.argv) != 3:
        sys.exit("Usage: python3 scripts/import.py /path/to/txt.zip /path/to/cache")
    archive_path, cache = Path(sys.argv[1]), Path(sys.argv[2])
    cache.mkdir(parents=True, exist_ok=True)
    catalogue_path = cache / "pseudocatalogue.csv"
    if not catalogue_path.exists():
        catalogue_path.write_bytes(fetch(CATALOGUE))
    rows = list(csv.DictReader(io.StringIO(catalogue_path.read_text(encoding="utf-8-sig"))))
    poetry = [row for row in rows if row["genre"] == "Translation missing: he.poetry"]
    authors = sorted({row["path"].split("/")[1] for row in poetry})
    profiles = {}
    unavailable = []
    for index, author in enumerate(authors, 1):
        filename = cache / f"{author}.html"
        if not filename.exists():
            print(f"Author {index}/{len(authors)}: {author}", flush=True)
            time.sleep(1.3)
            try:
                page = fetch(f"https://benyehuda.org/author/{author[1:]}")
            except urllib.error.HTTPError as error:
                if error.code != 404:
                    raise
                print(f"Author profile unavailable (HTTP 404): {author}", file=sys.stderr, flush=True)
                unavailable.append(author)
                continue
            filename.write_bytes(page)
        profiles[author] = parse_author(filename.read_text(encoding="utf-8"))

    works = []
    counts = {"unavailableProfile": 0, "unknownDate": 0, "afterCutoff": 0, "authorMismatch": 0}
    with zipfile.ZipFile(archive_path) as archive:
        for row in poetry:
            author_id = row["path"].split("/")[1]
            if author_id not in profiles:
                counts["unavailableProfile"] += 1
                continue
            profile, death, profile_name = profiles[author_id]
            if death is None:
                counts["unknownDate"] += 1
                continue
            if death >= 1600:
                counts["afterCutoff"] += 1
                continue
            if not profile_name or normalize_name(row["authors"]) != normalize_name(profile_name):
                counts["authorMismatch"] += 1
                continue
            path = "txt" + row["path"] + ".txt"
            text = clean_text(archive.read(path).decode("utf-8-sig"), row["ID"])
            works.append({
                "id": row["ID"],
                "title": row["title"],
                "author": row["authors"].strip(),
                "authorId": author_id,
                "death": death,
                "text": text,
                "collections": sorted(profile.works.get(row["ID"], set())),
            })
    if not works:
        raise RuntimeError("No matching works found; refusing to write an empty corpus")
    works.sort(key=lambda work: (work["author"], work["title"], int(work["id"])))
    output = {"release": RELEASE, "unavailableAuthorIds": unavailable, "excluded": counts, "works": works}
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data" / "poems.json").write_text(
        json.dumps(output, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    print(f"Imported {len(works)} poems by {len({w['authorId'] for w in works})} authors.", flush=True)


if __name__ == "__main__":
    main()

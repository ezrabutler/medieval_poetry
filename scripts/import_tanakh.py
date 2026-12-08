#!/usr/bin/env python3
"""Import the public-domain Sefaria Tanakh."""

import concurrent.futures
import json
import re
import urllib.request
from pathlib import Path

BOOKS = {
    "Genesis": "Gen", "Exodus": "Exod", "Leviticus": "Lev", "Numbers": "Num",
    "Deuteronomy": "Deut", "Joshua": "Josh", "Judges": "Judg",
    "I Samuel": "1Sam", "II Samuel": "2Sam", "I Kings": "1Kgs", "II Kings": "2Kgs",
    "Isaiah": "Isa", "Jeremiah": "Jer", "Ezekiel": "Ezek", "Hosea": "Hos",
    "Joel": "Joel", "Amos": "Amos", "Obadiah": "Obad", "Jonah": "Jonah",
    "Micah": "Mic", "Nahum": "Nah", "Habakkuk": "Hab", "Zephaniah": "Zeph",
    "Haggai": "Hag", "Zechariah": "Zech", "Malachi": "Mal", "Psalms": "Ps",
    "Proverbs": "Prov", "Job": "Job", "Song of Songs": "Song", "Ruth": "Ruth",
    "Lamentations": "Lam", "Ecclesiastes": "Eccl", "Esther": "Esth",
    "Daniel": "Dan", "Ezra": "Ezra", "Nehemiah": "Neh",
    "I Chronicles": "1Chr", "II Chronicles": "2Chr",
}
def fetch(url):
    with urllib.request.urlopen(url, timeout=90) as response:
        return response.read()


def import_book(item):
    title = item["title"]
    source = json.loads(fetch(item["json_url"]))
    if source.get("license") != "Public Domain" or source.get("versionTitle") != "Tanach with Nikkud":
        raise ValueError(f"Unexpected edition or license for {title}")
    if source.get("sectionNames") != ["Chapter", "Verse"] or not source.get("text"):
        raise ValueError(f"Unexpected structure for {title}")
    verses = []
    for chapter_num, chapter in enumerate(source["text"], 1):
        if not isinstance(chapter, list) or not chapter:
            raise ValueError(f"Invalid chapter {title} {chapter_num}")
        for verse_num, text in enumerate(chapter, 1):
            if not isinstance(text, str) or not text:
                raise ValueError(f"Missing verse {title} {chapter_num}:{verse_num}")
            note = ""
            if "<" in text or ">" in text:
                parts = re.fullmatch(r"(.*?)<br><small>\[(.*?)\]</small>", text)
                if not parts:
                    raise ValueError(f"Unexpected markup in {title} {chapter_num}:{verse_num}")
                text, note = parts.groups()
            verses.append([chapter_num, verse_num, text, note])
    return {"title": title, "heTitle": source["heTitle"], "verses": verses}


def main():
    index = json.loads(fetch("https://raw.githubusercontent.com/Sefaria/Sefaria-Export/master/books.json"))
    selected = [item for item in index["books"] if item.get("title") in BOOKS
                and item.get("language") == "Hebrew" and item.get("versionTitle") == "Tanach with Nikkud"
                and item.get("categories", [None])[0] == "Tanakh"]
    if len(selected) != len(BOOKS) or {item["title"] for item in selected} != set(BOOKS):
        raise ValueError("The Sefaria index does not contain all 39 expected books")
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
        results = list(executor.map(import_book, selected))
    by_title = {book["title"]: book for book in results}
    books = [by_title[title] for title in BOOKS]
    total = sum(len(book["verses"]) for book in books)
    output = {"books": books}
    Path("data/tanakh.json").write_text(json.dumps(output, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"Imported {len(books)} books and {total} verses.")


if __name__ == "__main__":
    main()

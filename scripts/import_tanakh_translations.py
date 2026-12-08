#!/usr/bin/env python3
"""Import the selected JPS translations from Sefaria."""

import concurrent.futures
import json
from html.parser import HTMLParser
from pathlib import Path

from import_tanakh import BOOKS, fetch

EDITIONS = {
    "jps1917": ("The Holy Scriptures A New Translation JPS 1917",
                "The Holy Scriptures: A New Translation (JPS 1917)", "Public Domain"),
    "jps1985": ("Tanakh The Holy Scriptures, published by JPS",
                "Tanakh: The Holy Scriptures, published by JPS", "CC-BY-NC"),
}


class TextExtractor(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.notes = []
        self.marker_pending = False

    def handle_starttag(self, tag, attrs):
        if tag == "br":
            self.parts.append("\n")
            return
        classes = dict(attrs).get("class", "").split()
        is_note = tag == "i" and "footnote" in classes
        is_marker = tag == "sup" and "footnote-marker" in classes
        self.notes.append((tag, is_note, is_marker))
        if is_marker:
            self.parts.append(" [")
        if is_note:
            if not self.marker_pending:
                self.parts.append(" [")
            self.marker_pending = False

    def handle_endtag(self, tag):
        if self.notes and self.notes[-1][0] == tag:
            _, is_note, is_marker = self.notes.pop()
            if is_note:
                self.parts.append("]")
            if is_marker:
                self.parts.append(": ")
                self.marker_pending = True

    def handle_data(self, data):
        self.parts.append(data)


def import_book(item):
    key, (_, title, license_name) = next(
        (key, edition) for key, edition in EDITIONS.items() if edition[0] == item["versionTitle"]
    )
    source = json.loads(fetch(item["json_url"]))
    if source.get("versionTitle") != title or source.get("license") != license_name:
        raise ValueError(f"Unexpected edition or license for {item['title']}: {key}")
    if source.get("sectionNames") != ["Chapter", "Verse"] or not source.get("text"):
        raise ValueError(f"Unexpected structure for {item['title']}: {key}")
    chapters = []
    for chapter in source["text"]:
        if not isinstance(chapter, list):
            raise ValueError(f"Invalid chapter for {item['title']}: {key}")
        verses = []
        for text in chapter:
            if not isinstance(text, str):
                raise ValueError(f"Invalid verse for {item['title']}: {key}")
            parser = TextExtractor()
            parser.feed(text)
            parser.close()
            verses.append("".join(parser.parts))
        chapters.append(verses)
    return key, item["title"], chapters


def main():
    index = json.loads(fetch("https://raw.githubusercontent.com/Sefaria/Sefaria-Export/master/books.json"))
    selected = [item for item in index["books"] if item.get("title") in BOOKS
                and item.get("language") == "English"
                and item.get("versionTitle") in {edition[0] for edition in EDITIONS.values()}
                and item.get("categories", [None])[0] == "Tanakh"]
    for key, (export_title, _, _) in EDITIONS.items():
        titles = [item["title"] for item in selected if item["versionTitle"] == export_title]
        if len(titles) != len(BOOKS) or set(titles) != set(BOOKS):
            raise ValueError(f"The Sefaria index does not contain all 39 books for {key}")
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
        imported = list(executor.map(import_book, selected))
    output = {key: {} for key in EDITIONS}
    for key, title, chapters in imported:
        output[key][title] = chapters
    Path("data/tanakh-translations.json").write_text(
        json.dumps(output, ensure_ascii=False, separators=(",", ":")) + "\n"
    )
    for key, books in output.items():
        print(f"{key}: {len(books)} books, {sum(len(c) for chapters in books.values() for c in chapters)} verse slots")


if __name__ == "__main__":
    main()

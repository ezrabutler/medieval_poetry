#!/usr/bin/env python3
"""Extract annotated poem HTML from the matching public-domain release."""

from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
import zipfile

ROOT = Path(__file__).resolve().parent.parent


class FootnoteValidator(HTMLParser):
    def __init__(self):
        super().__init__()
        self.references = []
        self.notes = set()
        self.has_notes = False

    def handle_starttag(self, tag, attributes):
        attributes = dict(attributes)
        classes = attributes.get("class", "").split()
        if tag == "div" and "footnotes" in classes:
            self.has_notes = True
        if tag == "a" and "footnote" in classes:
            href = attributes.get("href", "")
            if not re.fullmatch(r"#fn:\d+", href):
                raise ValueError(f"Unsupported footnote reference: {href}")
            self.references.append(href[1:])
        if tag == "li" and re.fullmatch(r"fn:\d+", attributes.get("id", "")):
            self.notes.add(attributes["id"])


def extract_annotated_html(source):
    bodies = list(re.finditer(r"<body\b[^>]*>", source, re.IGNORECASE))
    if len(bodies) != 2:
        raise ValueError("Unexpected source HTML body structure")
    end = re.search(r"</body\s*>", source[bodies[1].end():], re.IGNORECASE)
    if not end:
        raise ValueError("Missing source HTML body closing tag")
    content = source[bodies[1].end():bodies[1].end() + end.start()]
    parser = FootnoteValidator()
    parser.feed(content)
    if not parser.references and not parser.has_notes:
        return None
    if not parser.has_notes or not parser.references or set(parser.references) - parser.notes:
        raise ValueError("Source footnotes are incomplete")
    return content


def main():
    if len(sys.argv) != 2:
        sys.exit("Usage: python3 scripts/import_notes.py /path/to/html.zip")
    corpus = json.loads((ROOT / "data" / "poems.json").read_text(encoding="utf-8"))
    annotated = {}
    with zipfile.ZipFile(sys.argv[1]) as archive:
        for work in corpus["works"]:
            path = f"html/{work['authorId']}/m{work['id']}.html"
            source = archive.read(path).decode("utf-8-sig")
            content = extract_annotated_html(source)
            if content is not None:
                annotated[work["id"]] = content
    (ROOT / "data" / "footnotes.json").write_text(
        json.dumps(annotated, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    print(f"Imported structured footnotes for {len(annotated)} poems.")


if __name__ == "__main__":
    main()

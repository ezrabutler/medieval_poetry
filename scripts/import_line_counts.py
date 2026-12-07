#!/usr/bin/env python3
"""Count source text lines using the reader's plain-text and HTML layouts."""

from html.parser import HTMLParser
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent
BLOCKS = {"p", "blockquote", "div", "ol", "ul", "li", "h1", "h2", "h3", "h4", "pre", "table", "thead", "tbody", "tr"}
IGNORED = {"script", "style", "iframe", "object", "template"}
VOID = {"br", "hr", "img", "meta", "link", "input", "source", "wbr"}


class DisplayedLines(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.lines = []
        self.current = ""
        self.stack = []
        self.ignored = 0
        self.pre = 0

    def flush(self):
        if self.current.strip():
            self.lines.append(self.current.strip())
        self.current = ""

    def handle_starttag(self, tag, attributes):
        attributes = dict(attributes)
        classes = attributes.get("class", "").split()
        ignore = (tag in IGNORED or (tag == "div" and "footnotes" in classes)
                  or (tag == "a" and ("footnote" in classes or "reversefootnote" in classes)))
        if tag in VOID:
            if not self.ignored and tag == "br":
                self.flush()
            return
        if not self.ignored and not ignore and tag in BLOCKS:
            self.flush()
        self.stack.append((tag, ignore))
        if ignore:
            self.ignored += 1
        if tag == "pre":
            self.pre += 1

    def handle_startendtag(self, tag, attributes):
        self.handle_starttag(tag, attributes)
        if tag not in VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        if not self.stack or self.stack[-1][0] != tag:
            return
        _, ignore = self.stack.pop()
        if tag == "pre":
            self.pre -= 1
        if ignore:
            self.ignored -= 1
        elif not self.ignored and tag in BLOCKS:
            self.flush()

    def handle_data(self, data):
        if self.ignored:
            return
        data = data.replace("&nbsp;", "\u00a0")
        if self.pre:
            parts = data.split("\n")
            for part in parts[:-1]:
                self.current += part
                self.flush()
            self.current += parts[-1]
        else:
            self.current += re.sub(r"\s+", " ", data)


def count_plain_lines(text):
    _, separator, body = text.partition("\n")
    if not separator:
        return 0
    return sum(bool(line.replace("&nbsp;", "\u00a0").strip()) for line in body.splitlines())


def count_html_lines(html):
    parser = DisplayedLines()
    parser.feed(html)
    parser.flush()
    return len(parser.lines)


def main():
    data = ROOT / "data"
    works = json.loads((data / "poems.json").read_text(encoding="utf-8"))["works"]
    annotated = json.loads((data / "footnotes.json").read_text(encoding="utf-8"))
    counts = {
        work["id"]: (
            count_html_lines(annotated[work["id"]])
            if work["id"] in annotated else count_plain_lines(work["text"])
        )
        for work in works
    }
    (data / "line-counts.json").write_text(
        json.dumps(counts, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    print(f"Counted displayed lines for {len(counts)} poems.")


if __name__ == "__main__":
    main()

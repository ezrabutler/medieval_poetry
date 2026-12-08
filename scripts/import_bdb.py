#!/usr/bin/env python3
"""Import Sefaria's BDB entries and their published word-form associations."""

import json
import sys
from pathlib import Path

from bson import decode_file_iter

LEXICONS = {"BDB Dictionary", "BDB Aramaic Dictionary"}


def main(directory):
    directory = Path(directory)
    entries = []
    with (directory / "lexicon_entry.bson").open("rb") as source:
        for entry in decode_file_iter(source):
            if entry.get("parent_lexicon") in LEXICONS:
                del entry["_id"]
                entries.append(entry)
    forms = {}
    with (directory / "word_form.bson").open("rb") as source:
        for word in decode_file_iter(source):
            form = word.get("c_form")
            if not isinstance(form, str) or not form:
                continue
            for lookup in word.get("lookups", []):
                lexicon = lookup.get("parent_lexicon")
                headword = lookup.get("headword")
                if lexicon in LEXICONS and isinstance(headword, str):
                    forms.setdefault((lexicon, headword), set()).add(form)
    if not entries or not forms:
        raise ValueError("Sefaria's BDB entries or word-form associations are empty")
    Path("data/bdb.json").write_text(
        json.dumps(entries, ensure_ascii=False, separators=(",", ":")) + "\n"
    )
    Path("data/bdb-forms.json").write_text(
        json.dumps([[lexicon, headword, sorted(words)]
                    for (lexicon, headword), words in sorted(forms.items())],
                   ensure_ascii=False, separators=(",", ":")) + "\n"
    )
    print(f"Imported {len(entries)} BDB entries and {len(forms)} headword associations.")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python3 scripts/import_bdb.py /path/to/dump/sefaria")
    main(sys.argv[1])

#!/usr/bin/env python3
"""Import Sefaria's Jastrow entries and word-form associations."""

import json
import sys
from pathlib import Path

from bson import decode_file_iter

LEXICON = "Jastrow Dictionary"


def main(directory):
    directory = Path(directory)
    entries = []
    with (directory / "lexicon_entry.bson").open("rb") as source:
        for entry in decode_file_iter(source):
            if entry.get("parent_lexicon") == LEXICON:
                del entry["_id"]
                entries.append(entry)
    forms = {}
    with (directory / "word_form.bson").open("rb") as source:
        for word in decode_file_iter(source):
            form = word.get("c_form")
            if not isinstance(form, str) or not form:
                continue
            for lookup in word.get("lookups", []):
                headword = lookup.get("headword")
                if lookup.get("parent_lexicon") == LEXICON and isinstance(headword, str):
                    forms.setdefault(headword, set()).add(form)
    if not entries or not forms:
        raise ValueError("Sefaria's Jastrow entries or word-form associations are empty")
    for index in range(3):
        chunk = entries[len(entries) * index // 3:len(entries) * (index + 1) // 3]
        Path(f"data/jastrow-{index + 1}.json").write_text(
            json.dumps(chunk, ensure_ascii=False, separators=(",", ":")) + "\n"
        )
    Path("data/jastrow-forms.json").write_text(
        json.dumps([[LEXICON, headword, sorted(words)] for headword, words in sorted(forms.items())],
                   ensure_ascii=False, separators=(",", ":")) + "\n"
    )
    print(f"Imported {len(entries)} Jastrow entries and {len(forms)} headword associations.")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python3 scripts/import_jastrow.py /path/to/dump/sefaria")
    main(sys.argv[1])

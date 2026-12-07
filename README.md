# שירה עברית עד שנת 1600

A Hebrew-language reader for public-domain poetry from [Project Ben-Yehuda](https://benyehuda.org/).

Run `npm start` and open http://localhost:3000. Search works with or without Hebrew vowel marks and optionally highlight matching text. Select one or more authors to browse their poem titles and open a poem, or filter by source collection names and minimum/maximum line counts. Line counts exclude the separate title and footnotes but include all other displayed text, including introductory or source text and any title repeated inside the body. Dots link to source footnotes. `npm test` runs the tests; `npm run build` creates the static site in `dist/`.

The corpus uses the March 2026 public-domain dump. It includes poetry attributed to authors whose Project Ben-Yehuda profile explicitly gives a death year before 1600. Anonymous authors, unavailable profiles, missing or ambiguous dates, and names that cannot be matched to the profile are excluded. This is an author-date proxy, not a date for each poem, and is not a guarantee of completeness. Unavailable author IDs are recorded in the generated data.

Collection names are taken from the source author's collection hierarchy, not inferred from poem content. A poem without a source collection is not classified. Texts are public domain; credit to Project Ben-Yehuda volunteers.

To regenerate the corpus, download `txt.zip` from the [2026-03 release](https://github.com/projectbenyehuda/public_domain_dump/releases/tag/2026-03), then run `python3 scripts/import.py /path/to/txt.zip /path/to/cache`. The importer caches source author pages and requests them at a maximum of approximately 46 per minute. Generated `data/poems.json` is required for the site and build.

Download `html.zip` from the same release and run `python3 scripts/import_notes.py /path/to/html.zip` after importing the corpus to regenerate `data/footnotes.json`.

Run `python3 scripts/import_line_counts.py` after regenerating the corpus and footnotes to regenerate `data/line-counts.json`.

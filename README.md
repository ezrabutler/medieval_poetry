# Hebrew Poetry Before 1600

A reader with an English interface for public-domain Hebrew poetry from [Project Ben-Yehuda](https://benyehuda.org/).

Run `npm install`, then `npm start` with Node.js 24 and open http://localhost:3000. Search works with or without Hebrew vowel marks and optionally highlight matching text. Select one or more authors to browse their poem titles and open a poem, or filter by minimum/maximum line counts. Line counts exclude the separate title and footnotes but include all other displayed text, including introductory or source text and any title repeated inside the body. Dots link to source footnotes. `npm test` runs the tests; `npm run build` creates the static site in `dist/`.

The author list reflects the text and line-count filters, independently of author selections so multiple authors can still be selected. A selected author with no matching poems remains available separately for removal. The latest valid line-count limits and selected authors are saved automatically and restored across devices; text searches are not saved.

Open a poem's workspace to manually write a translation, select two to four words in the poem or translation as a group, assign a separate meaning to each selected word, and attach biblical references to a selected word or phrase in the poem. Save explicitly using the workspace button. Pairings and references are anchored to their selected text; if editing changes a selected location, it is flagged for recreation. Older references without attached text can be attached manually. Local development saves in `.local/workspaces.sqlite` on this computer; this is separate from the online database and is not synchronized.

The Analyzed Poems section lists poems with a saved translation, pairing, or biblical reference.

In a poem workspace, search the Hebrew Tanakh by entering a word or selecting a word in the poem. Choose exact words, words containing the input, Sefaria's BDB or Jastrow-associated word forms, or all of these. Results put exact matches first, followed by dictionary forms and containing words. Searches ignore vowel marks. The dictionary options use Sefaria's associations with headwords, including multiple associations where supplied; they are not a complete list of all words derived from a root. BDB and Jastrow entries are available under the search results. Search runs in a browser worker.

The BDB dictionary is Francis Brown, S. R. Driver, and Charles A. Briggs, *A Hebrew and English Lexicon of the Old Testament* (Oxford, 1906), imported from Sefaria's public-domain edition. The associated word-form mappings are Sefaria data derived from BDB Augmented Strong, which Sefaria attributes to [Open Scriptures](https://github.com/openscriptures/strongs) and Larry Pierce's Online Bible. These associations do not provide a complete root analysis.

Jastrow is Marcus Jastrow's *A Dictionary of the Targumim, the Talmud Babli and Yerushalmi, and the Midrashic Literature* (London, 1903), imported from Sefaria's public-domain edition. Sefaria's Jastrow word-form associations concern rabbinic Hebrew and Aramaic, not specifically biblical Hebrew.

Optionally show either JPS 1917 or JPS 1985 beneath each Hebrew verse. Both are from Sefaria and indexed by book, chapter, and verse. JPS 1917 is public domain. *Tanakh: The Holy Scriptures*, © Jewish Publication Society, is distributed through Sefaria under [CC BY-NC](https://creativecommons.org/licenses/by-nc/4.0/); this edition is for noncommercial use. The imported text converts Sefaria's markup to plain text, retaining its notes. The JPS 1985 export has no text for Joshua 21:36–37; the interface reports unavailable translations for these verses.

The Tanakh text is the public-domain “Tanach with Nikkud” edition from [Sefaria Export](https://github.com/Sefaria/Sefaria-Export), sourced from the Westminster Leningrad Codex. The two appended repetitions in Sefaria's text are also searchable. Run `python3 scripts/import_tanakh.py` to regenerate the corpus.

Run `python3 scripts/import_tanakh_translations.py` to regenerate the JPS translations. To regenerate the dictionaries and associations, extract `lexicon_entry.bson` and `word_form.bson` from Sefaria's [public database backup](https://storage.googleapis.com/sefaria-mongo-backup/dump_small.tar.gz), install Python's `pymongo` package, and run `python3 scripts/import_bdb.py /path/to/dump/sefaria` and `python3 scripts/import_jastrow.py /path/to/dump/sefaria`.

## Private Cloudflare deployment

The Worker uses Cloudflare Access to authenticate every request and D1 to store workspace data. It refuses requests if Access settings are missing or an authenticated email is not the configured owner. Configure a Cloudflare Access application for the deployed hostname with a policy allowing only the owner's email address. Configure the Worker variables `TEAM_DOMAIN` (the exact `https://<team>.cloudflareaccess.com` origin), `POLICY_AUD` (the Access application audience tag), and `ALLOWED_EMAIL` (the owner's email). Do not expose an unprotected Worker route or bypass the Access policy.

The D1 database binding in `wrangler.jsonc` points to the project's database. Apply the database migration before deploying:

```sh
npx wrangler d1 migrations apply medieval-poetry --remote
npm run build
npx wrangler deploy
```

The migrations `migrations/0001_workspace.sql` and `migrations/0002_filter_preferences.sql` create the workspace and saved-filter tables and **must be applied** to the remote database. Configure Access and its Worker variables before using the deployed app. Cloudflare account setup, the database, private-access policy, and deployment are not created by this repository alone.

The corpus uses the March 2026 public-domain dump. It includes poetry attributed to authors whose Project Ben-Yehuda profile explicitly gives a death year before 1600. Anonymous authors, unavailable profiles, missing or ambiguous dates, and names that cannot be matched to the profile are excluded. This is an author-date proxy, not a date for each poem, and is not a guarantee of completeness. Unavailable author IDs are recorded in the generated data.

Collection names are taken from the source author's collection hierarchy, not inferred from poem content. A poem without a source collection is not classified. Texts are public domain; credit to Project Ben-Yehuda volunteers.

To regenerate the corpus, download `txt.zip` from the [2026-03 release](https://github.com/projectbenyehuda/public_domain_dump/releases/tag/2026-03), then run `python3 scripts/import.py /path/to/txt.zip /path/to/cache`. The importer caches source author pages and requests them at a maximum of approximately 46 per minute. Generated `data/poems.json` is required for the site and build.

Download `html.zip` from the same release and run `python3 scripts/import_notes.py /path/to/html.zip` after importing the corpus to regenerate `data/footnotes.json`.

Run `python3 scripts/import_line_counts.py` after regenerating the corpus and footnotes to regenerate `data/line-counts.json`.

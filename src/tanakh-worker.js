import { dictionaryAssociations, headwordKey, searchTanakh } from "./tanakh.js";
import { normalize } from "./search.js";

let dataPromise;
let dictionaryPromise;
async function loadData() {
  if (!dataPromise) {
    dataPromise = Promise.all(["/data/tanakh.json", "/data/bdb-forms.json", "/data/jastrow-forms.json"].map(async (url) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
      return response.json();
    })).catch((error) => { dataPromise = null; throw error; });
  }
  return dataPromise;
}

self.addEventListener("message", async ({ data: { type, id, query, mode, entries } }) => {
  try {
    if (type === "dictionary") {
      if (!dictionaryPromise) {
        dictionaryPromise = Promise.all(["bdb", "jastrow-1", "jastrow-2", "jastrow-3"].map(async (name) => {
          const response = await fetch(`/data/${name}.json`);
          if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
          return response.json();
        })).then((parts) => parts.flat()).catch((error) => { dictionaryPromise = null; throw error; });
      }
      const dictionary = await dictionaryPromise;
      const linked = new Set(entries.map(({ lexicon, headword }) => `${lexicon}\n${headword}`));
      const matching = dictionary.filter((entry) => linked.has(`${entry.parent_lexicon}\n${entry.headword}`) ||
        headwordKey(entry.headword) === normalize(query));
      self.postMessage({ type, id, entries: matching });
      return;
    }
    const [corpus, bdb, jastrow] = await loadData();
    const associations = bdb.concat(jastrow);
    const results = searchTanakh(corpus, query, mode, associations);
    const linkedEntries = dictionaryAssociations(associations, query).map(([lexicon, headword]) => ({ lexicon, headword }));
    self.postMessage({ type, id, results, entries: linkedEntries });
  } catch (error) {
    self.postMessage({ type, id, error: error.message });
  }
});

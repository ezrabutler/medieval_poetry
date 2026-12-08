import { normalize } from "./search.js";

const wordPattern = /[\u05d0-\u05ea][\u05d0-\u05ea\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u200c\u200d]*/gu;

export function headwordKey(headword) {
  return normalize(headword).replace(/[0-9⁰¹²³⁴⁵⁶⁷⁸⁹ⅠⅡⅢIVᴵ ]/gu, "");
}

export function dictionaryAssociations(associations, input) {
  const query = normalize(input);
  return associations.filter(([, headword, forms]) =>
    headwordKey(headword) === query ||
    forms.some((form) => normalize(form) === query));
}

export function searchTanakh(corpus, input, mode, associations = []) {
  const query = normalize(input);
  if (!/^[\u05d0-\u05ea]+$/u.test(query)) throw new Error("Enter one Hebrew word.");
  if (!["exact", "containing", "dictionary", "jastrow", "all"].includes(mode)) throw new Error("Invalid search mode.");
  const related = new Set();
  if (mode === "dictionary" || mode === "jastrow" || mode === "all") {
    for (const [lexicon, , forms] of dictionaryAssociations(associations, query)) {
      if (mode === "dictionary" && lexicon === "Jastrow Dictionary") continue;
      if (mode === "jastrow" && lexicon !== "Jastrow Dictionary") continue;
      for (const form of forms) related.add(normalize(form));
    }
  }
  const results = [];
  for (const book of corpus.books) {
    for (const [chapter, verse, text, note] of book.verses) {
      const matches = [];
      const noteMatches = [];
      let rank = Infinity;
      const find = (content, output) => {
        for (const match of content.matchAll(wordPattern)) {
          const word = normalize(match[0]);
          let score = Infinity;
          if (word === query) score = 0;
          else if (related.has(word)) score = 1;
          else if ((mode === "containing" || mode === "all") && word.includes(query)) score = 2;
          if (score !== Infinity) {
            rank = Math.min(rank, score);
            output.push({ start: match.index, end: match.index + match[0].length });
          }
        }
      };
      find(text, matches);
      if (note) find(note, noteMatches);
      if (rank !== Infinity) results.push({ book: book.title, chapter, verse, text, note, matches, noteMatches, rank });
    }
  }
  results.sort((a, b) => a.rank - b.rank);
  return results;
}

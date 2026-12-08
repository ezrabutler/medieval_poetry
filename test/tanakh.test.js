import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dictionaryAssociations, searchTanakh } from "../src/tanakh.js";

const corpus = { books: [{ title: "Test", verses: [
  [1, 1, "נָזַל וְנֹזְלִים", ""],
  [1, 2, "יִזַּל", ""],
  [1, 3, "נזלים", ""],
  [1, 4, "מֶלֶךְ", "נָזַל"],
] }] };
const associations = [["BDB Dictionary", "נָזַל", ["ונזלים", "יזל"]]];

test("exact, containing and dictionary searches have independently selectable breadth", () => {
  assert.deepEqual(searchTanakh(corpus, "נזל", "exact", associations).map((x) => x.verse), [1, 4]);
  assert.deepEqual(searchTanakh(corpus, "נזל", "containing", associations).map((x) => x.verse), [1, 4, 3]);
  assert.deepEqual(searchTanakh(corpus, "נזל", "dictionary", associations).map((x) => x.verse), [1, 4, 2]);
  const all = searchTanakh(corpus, "נזל", "all", associations);
  assert.deepEqual(all.map((x) => x.verse), [1, 4, 2, 3]);
  assert.equal(all[0].matches.length, 2);
  assert.equal(all[1].note.slice(all[1].noteMatches[0].start, all[1].noteMatches[0].end), "נָזַל");
});

test("a mapped inflected form finds the headword and its other forms", () => {
  assert.deepEqual(dictionaryAssociations(associations, "יִזַּל"), associations);
  assert.deepEqual(searchTanakh(corpus, "יִזַּל", "dictionary", associations).map((x) => x.verse), [2, 1]);
});

test("Jastrow forms can be selected independently or combined with BDB forms", () => {
  const both = [...associations, ["Jastrow Dictionary", "נָזַל", ["נזלים"]]];
  assert.deepEqual(searchTanakh(corpus, "נזל", "dictionary", both).map((x) => x.verse), [1, 4, 2]);
  assert.deepEqual(searchTanakh(corpus, "נזל", "jastrow", both).map((x) => x.verse), [1, 4, 3]);
  assert.deepEqual(searchTanakh(corpus, "נזל", "all", both).map((x) => x.verse), [1, 4, 2, 3]);
});

test("invalid queries and modes are rejected", () => {
  for (const query of ["", "אב גד", "abc", "\u05b4"]) {
    assert.throws(() => searchTanakh(corpus, query, "all", associations), /Enter one Hebrew word/);
  }
  assert.throws(() => searchTanakh(corpus, "נזל", "invalid"), /Invalid search mode/);
});

test("imported Sefaria forms and JPS translations align to Hebrew references", () => {
  const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), "utf8"));
  const data = load("tanakh");
  const forms = load("bdb-forms");
  const jastrowForms = load("jastrow-forms");
  const translations = load("tanakh-translations");
  assert.equal(data.books.length, 39);
  assert.equal(data.books.reduce((sum, book) => sum + book.verses.length, 0), 23206);
  assert.ok(searchTanakh(data, "נזל", "dictionary", forms).some((verse) =>
    verse.book === "Numbers" && verse.chapter === 24 && verse.verse === 7));
  assert.ok(dictionaryAssociations(jastrowForms, "נזל").some(([lexicon]) => lexicon === "Jastrow Dictionary"));
  assert.match(translations.jps1917.Genesis[0][0], /In the beginning/);
  assert.match(translations.jps1985.Genesis[0][0], /God began to create/);
  assert.equal(translations.jps1985.Joshua[20][35], "");
});

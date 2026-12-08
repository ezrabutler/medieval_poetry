import test from "node:test";
import assert from "node:assert/strict";
import { filterByLineCount, filterEligibleWorks, filterWorks, matchPartRanges, matchRanges } from "../src/search.js";

const works = [
  { title: "שיר", author: "יהודה", authorId: "p1", text: "לִבִּי בְמִזְרָח", collections: ["שירי חול"] },
  { title: "פיוט", author: "שלמה", authorId: "p2", text: "שחר אבקשך", collections: ["שירי קודש"] },
  { title: "שיר אחר", author: "שלמה", authorId: "p2", text: "לבי", collections: [] },
];

test("finds text without Hebrew vowel marks", () => {
  assert.deepEqual(filterWorks(works, "לבי במזרח", new Set(), new Set()), [works[0]]);
});

test("searches across encoded nonbreaking spaces as displayed", () => {
  const poem = { title: "שיר", author: "יוצר", authorId: "p1", text: "לב&nbsp;שלם", collections: [] };
  assert.deepEqual(filterWorks([poem], "לב שלם", new Set(), new Set()), [poem]);
});

test("matches any selected author while combining author and collection filters", () => {
  assert.deepEqual(filterWorks(works, "", new Set(["p1", "p2"]), new Set(["שירי קודש"])), [works[1]]);
});

test("does not invent classifications for unclassified works", () => {
  assert.deepEqual(filterWorks(works, "", new Set(["p2"]), new Set(["שירי חול"])), []);
});

test("filters by inclusive minimum and maximum line counts", () => {
  const poems = [{ id: "1" }, { id: "2" }, { id: "3" }];
  const counts = { 1: 2, 2: 6, 3: 10 };
  assert.deepEqual(filterByLineCount(poems, counts, 6, 10), [poems[1], poems[2]]);
  assert.deepEqual(filterByLineCount(poems, counts, null, 2), [poems[0]]);
  assert.deepEqual(filterByLineCount(poems, counts, 10, null), [poems[2]]);
});

test("available authors reflect the combined text and line-count filters", () => {
  const poems = works.map((work, index) => ({ ...work, id: String(index) }));
  const counts = { 0: 3, 1: 6, 2: 5 };
  const authors = (query, minimum, maximum) => new Set(
    filterEligibleWorks(poems, query, counts, minimum, maximum).map((work) => work.authorId)
  );
  assert.deepEqual(authors("", 2, 5), new Set(["p1", "p2"]));
  assert.deepEqual(authors("במזרח", 2, 5), new Set(["p1"]));
  assert.deepEqual(authors("שחר", 2, 5), new Set());
  assert.deepEqual(authors("", null, null), new Set(["p1", "p2"]));
});

test("highlights every match including its Hebrew vowel marks", () => {
  const text = "לִבִּי בְמִזְרָח וְלִבִּי";
  assert.deepEqual(matchRanges(text, "לבי").map(({ start, end }) => text.slice(start, end)), ["לִבִּי", "לִבִּי"]);
});

test("highlights phrases across whitespace and ignores bidi controls", () => {
  const text = "לִבִּי\u200f \n בְמִזְרָח";
  assert.deepEqual(matchRanges(text, "לבי במזרח").map(({ start, end }) => text.slice(start, end)), [text]);
});

test("does not highlight empty or absent searches", () => {
  assert.deepEqual(matchRanges("לִבִּי", " \u05b4 "), []);
  assert.deepEqual(matchRanges("לִבִּי", "שמש"), []);
});

test("does not duplicate a character when multiple matches share a grapheme", () => {
  const text = "a\u0301\u0301";
  assert.deepEqual(matchRanges(text, "\u0301"), [{ start: 0, end: text.length }]);
});

test("highlights a phrase across separately formatted text nodes", () => {
  assert.deepEqual(matchPartRanges(["בְּמִזְרָח", ": בארץ"], "במזרח: בארץ"), [
    [{ start: 0, end: "בְּמִזְרָח".length }],
    [{ start: 0, end: ": בארץ".length }],
  ]);
});

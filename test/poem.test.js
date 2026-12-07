import test from "node:test";
import assert from "node:assert/strict";
import { formatPoem } from "../src/poem.js";

test("keeps poem lines while removing extra empty lines", () => {
  assert.equal(formatPoem("א\n\n\n\nב\n \nג"), "א\nב\nג");
});

test("displays the source nonbreaking space rather than an HTML entity", () => {
  assert.equal(formatPoem("ביאור&nbsp;↩︎"), "ביאור\u00a0↩︎");
});

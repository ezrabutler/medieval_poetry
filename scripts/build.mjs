import { cp, mkdir, readFile } from "node:fs/promises";

const data = JSON.parse(await readFile("data/poems.json", "utf8"));
if (!Array.isArray(data.works) || !data.works.length) throw new Error("The poem corpus is empty");
const notes = JSON.parse(await readFile("data/footnotes.json", "utf8"));
if (!notes || Array.isArray(notes) || typeof notes !== "object") throw new Error("Invalid footnote data");
const counts = JSON.parse(await readFile("data/line-counts.json", "utf8"));
if (data.works.some((work) => !Number.isSafeInteger(counts[work.id]) || counts[work.id] < 0)) {
  throw new Error("Missing or invalid poem line counts");
}
const tanakh = JSON.parse(await readFile("data/tanakh.json", "utf8"));
if (tanakh.books?.length !== 39 || tanakh.books.some((book) => !book.verses?.length)) {
  throw new Error("The Tanakh corpus is incomplete");
}
const dictionary = JSON.parse(await readFile("data/bdb.json", "utf8"));
const forms = JSON.parse(await readFile("data/bdb-forms.json", "utf8"));
const jastrowForms = JSON.parse(await readFile("data/jastrow-forms.json", "utf8"));
const jastrow = await Promise.all([1, 2, 3].map(async (part) => JSON.parse(await readFile(`data/jastrow-${part}.json`, "utf8"))));
const translations = JSON.parse(await readFile("data/tanakh-translations.json", "utf8"));
if (!dictionary.length || !forms.length || !jastrowForms.length || jastrow.some((part) => !part.length) || ["jps1917", "jps1985"].some((edition) =>
  tanakh.books.some((book) => !Array.isArray(translations[edition]?.[book.title])))) {
  throw new Error("The dictionaries, word forms, or JPS translations are incomplete");
}
await mkdir("dist", { recursive: true });
for (const path of ["index.html", "style.css", "src", "data"]) {
  await cp(path, `dist/${path}`, { recursive: true });
}
console.log(`Built ${data.works.length} poems into dist/`);

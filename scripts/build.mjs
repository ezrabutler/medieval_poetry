import { cp, mkdir, readFile } from "node:fs/promises";

const data = JSON.parse(await readFile("data/poems.json", "utf8"));
if (!Array.isArray(data.works) || !data.works.length) throw new Error("The poem corpus is empty");
const notes = JSON.parse(await readFile("data/footnotes.json", "utf8"));
if (!notes || Array.isArray(notes) || typeof notes !== "object") throw new Error("Invalid footnote data");
const counts = JSON.parse(await readFile("data/line-counts.json", "utf8"));
if (data.works.some((work) => !Number.isSafeInteger(counts[work.id]) || counts[work.id] < 0)) {
  throw new Error("Missing or invalid poem line counts");
}
await mkdir("dist", { recursive: true });
for (const path of ["index.html", "style.css", "src", "data"]) {
  await cp(path, `dist/${path}`, { recursive: true });
}
console.log(`Built ${data.works.length} poems into dist/`);

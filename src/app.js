import { filterByLineCount, filterWorks, matchPartRanges, matchRanges, normalize } from "./search.js";
import { formatPoem } from "./poem.js";

const query = document.querySelector("#query");
const filters = document.querySelector("#filters");
const count = document.querySelector("#count");
const results = document.querySelector("#results");
const more = document.querySelector("#more");
const clear = document.querySelector("#clear");
const showHighlights = document.querySelector("#show-highlights");
const minLines = document.querySelector("#min-lines");
const maxLines = document.querySelector("#max-lines");
const lineError = document.querySelector("#line-error");
let works = [];
let matching = [];
let annotated = {};
let lineCounts = {};
let visible = 30;
const selectedAuthors = new Set();
const selectedCollections = new Set();

function makeFilter(title, options, selected) {
  const details = document.createElement("details");
  details.className = "filter";
  details.open = true;
  const summary = document.createElement("summary");
  summary.textContent = title;
  details.append(summary);
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = `חיפוש ${title}`;
  search.setAttribute("aria-label", `חיפוש ${title}`);
  details.append(search);
  const list = document.createElement("div");
  list.className = "options";
  for (const [value, label] of options) {
    const option = document.createElement("label");
    option.className = "option";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = value;
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) selected.add(value);
      else selected.delete(value);
      update();
    });
    const text = document.createElement("span");
    text.textContent = label;
    option.append(checkbox, text);
    list.append(option);
  }
  search.addEventListener("input", () => {
    const needle = normalize(search.value);
    for (const option of list.children) {
      option.hidden = !normalize(option.textContent).includes(needle);
    }
  });
  details.append(list);
  filters.append(details);
}

function appendHighlights(element, text, ranges) {
  let position = 0;
  for (const range of ranges) {
    element.append(document.createTextNode(text.slice(position, range.start)));
    const mark = document.createElement("mark");
    mark.textContent = text.slice(range.start, range.end);
    element.append(mark);
    position = range.end;
  }
  element.append(document.createTextNode(text.slice(position)));
}

function highlight(element, text, search) {
  appendHighlights(element, text, matchRanges(text, search));
}

function highlightSource(element, search) {
  if (!normalize(search)) return;
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!node.parentElement.closest(".note-reference")) nodes.push(node);
  }
  const ranges = matchPartRanges(nodes.map((node) => node.textContent), search);
  for (let i = 0; i < nodes.length; i++) {
    if (!ranges[i].length) continue;
    const fragment = document.createDocumentFragment();
    appendHighlights(fragment, nodes[i].textContent, ranges[i]);
    nodes[i].replaceWith(fragment);
  }
}

const sourceTags = new Set([
  "p", "br", "blockquote", "div", "span", "strong", "em", "b", "i", "ol", "ul", "li",
  "hr", "table", "thead", "tbody", "tr", "th", "td", "h1", "h2", "h3", "h4", "pre", "code", "sub", "sup",
]);

function sourceNode(node, workId) {
  const fragment = document.createDocumentFragment();
  if (node.nodeType === Node.TEXT_NODE) {
    fragment.append(document.createTextNode(node.textContent.replace(/&nbsp;/g, "\u00a0")));
    return fragment;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return fragment;
  const tag = node.tagName.toLowerCase();
  if (tag === "a" && (node.classList.contains("footnote") || node.classList.contains("reversefootnote"))) return fragment;
  if (["script", "style", "iframe", "object", "template"].includes(tag)) return fragment;

  const element = sourceTags.has(tag) ? document.createElement(tag) : fragment;
  if (tag === "div" && node.classList.contains("footnotes")) {
    element.className = "footnotes";
    const heading = document.createElement("h4");
    heading.textContent = "הערות";
    element.append(heading);
  }
  if (tag === "li" && /^fn:\d+$/.test(node.id)) {
    element.id = `note-${workId}-${node.id.slice(3)}`;
  }
  if (["p", "h1", "h2", "h3", "h4"].includes(tag) && !node.closest(".footnotes")) {
    for (const reference of node.querySelectorAll("a.footnote")) {
      const match = /^#fn:(\d+)$/.exec(reference.getAttribute("href"));
      if (!match) continue;
      const dot = document.createElement("a");
      dot.className = "note-reference";
      dot.href = `#note-${workId}-${match[1]}`;
      dot.setAttribute("aria-label", `מעבר להערה ${match[1]}`);
      dot.title = `הערה ${match[1]}`;
      dot.textContent = "●";
      element.append(dot);
    }
  }
  for (const child of node.childNodes) element.append(sourceNode(child, workId));
  if (element !== fragment) fragment.append(element);
  return fragment;
}

function poemContents(work) {
  const contents = document.createDocumentFragment();
  const body = document.createElement("div");
  body.className = "poem-text";
  if (annotated[work.id]) {
    body.classList.add("source-poem");
    const source = new DOMParser().parseFromString(annotated[work.id], "text/html");
    for (const child of source.body.childNodes) body.append(sourceNode(child, work.id));
    highlightSource(body, query.value);
  } else {
    highlight(body, formatPoem(work.text), query.value);
  }
  const source = document.createElement("a");
  source.href = `https://benyehuda.org/read/${encodeURIComponent(work.id)}`;
  source.textContent = "לשיר בפרויקט בן־יהודה";
  source.target = "_blank";
  source.rel = "noopener noreferrer";
  contents.append(body);
  if (work.collections.length) {
    const collections = document.createElement("p");
    collections.className = "collections";
    collections.textContent = `אוספים: ${work.collections.join(" · ")}`;
    contents.append(collections);
  }
  contents.append(source);
  return contents;
}

function poemCard(work) {
  const card = document.createElement("article");
  card.className = "poem";
  const heading = document.createElement("h3");
  highlight(heading, work.title, query.value);
  const author = document.createElement("p");
  author.className = "author";
  highlight(author, work.author, query.value);
  card.append(heading, author, poemContents(work));
  return card;
}

function poemListItem(work) {
  const item = document.createElement("details");
  item.className = "poem-item";
  const summary = document.createElement("summary");
  const title = document.createElement("span");
  title.className = "poem-item-title";
  highlight(title, work.title, query.value);
  const author = document.createElement("span");
  author.className = "poem-item-author";
  highlight(author, work.author, query.value);
  summary.append(title, author);
  item.append(summary);
  item.addEventListener("toggle", () => {
    if (item.open && item.children.length === 1) {
      const contents = document.createElement("div");
      contents.className = "poem-item-contents";
      contents.append(poemContents(work));
      item.append(contents);
    }
  });
  return item;
}

function render() {
  const byAuthor = selectedAuthors.size > 0;
  results.replaceChildren(...(byAuthor ? matching.map(poemListItem) : matching.slice(0, visible).map(poemCard)));
  count.textContent = `${matching.length.toLocaleString("he-IL")} שירים`;
  more.hidden = byAuthor || visible >= matching.length;
  if (!matching.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "לא נמצאו שירים. נסו לשנות את החיפוש או את הסינון.";
    results.append(empty);
  }
}

function update() {
  visible = 30;
  const minimum = minLines.value === "" ? null : Number(minLines.value);
  const maximum = maxLines.value === "" ? null : Number(maxLines.value);
  const invalid = !minLines.validity.valid || !maxLines.validity.valid ||
    (minimum !== null && !Number.isSafeInteger(minimum)) ||
    (maximum !== null && !Number.isSafeInteger(maximum));
  if (invalid || (minimum !== null && maximum !== null && minimum > maximum)) {
    lineError.textContent = invalid ? "יש להזין מספרים שלמים שאינם שליליים." : "המספר המזערי חייב להיות קטן מהמספר המרבי או שווה לו.";
    results.replaceChildren();
    count.textContent = "";
    more.hidden = true;
    return;
  }
  lineError.textContent = "";
  matching = filterWorks(works, query.value, selectedAuthors, selectedCollections);
  if (minimum !== null || maximum !== null) {
    matching = filterByLineCount(matching, lineCounts, minimum, maximum);
  }
  render();
}

query.addEventListener("input", update);
minLines.addEventListener("input", update);
maxLines.addEventListener("input", update);
showHighlights.addEventListener("change", () => {
  results.classList.toggle("hide-highlights", !showHighlights.checked);
});
more.addEventListener("click", () => {
  visible += 30;
  render();
});
clear.addEventListener("click", () => {
  query.value = "";
  minLines.value = "";
  maxLines.value = "";
  selectedAuthors.clear();
  selectedCollections.clear();
  for (const checkbox of filters.querySelectorAll('input[type="checkbox"]')) checkbox.checked = false;
  for (const search of filters.querySelectorAll('input[type="search"]')) {
    search.value = "";
    search.dispatchEvent(new Event("input"));
  }
  update();
});

try {
  const [response, notesResponse, countsResponse] = await Promise.all([
    fetch("./data/poems.json"),
    fetch("./data/footnotes.json"),
    fetch("./data/line-counts.json"),
  ]);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (!notesResponse.ok) throw new Error(`HTTP ${notesResponse.status}`);
  if (!countsResponse.ok) throw new Error(`HTTP ${countsResponse.status}`);
  const [data, notes, counts] = await Promise.all([response.json(), notesResponse.json(), countsResponse.json()]);
  if (data.works.some((work) => !Number.isSafeInteger(counts[work.id]) || counts[work.id] < 0)) {
    throw new Error("נתוני מספר השורות אינם מלאים או אינם תקינים");
  }
  annotated = notes;
  lineCounts = counts;
  works = data.works;
  const excluded = data.excluded;
  if (excluded) {
    const unknown = excluded.unavailableProfile + excluded.unknownDate + excluded.authorMismatch;
    document.querySelector("#coverage").textContent =
      `${unknown.toLocaleString("he-IL")} יצירות שירה במאגר המקור הושמטו כי פרטי היוצר או תאריך הפטירה לא אומתו; אין בכך קביעה שהן מתקופה זו.`;
  }
  const authors = new Map(works.map((work) => [work.authorId, work.author]));
  const collections = new Set(works.flatMap((work) => work.collections));
  const sortByLabel = (a, b) => a[1].localeCompare(b[1], "he");
  makeFilter("יוצרים", [...authors].sort(sortByLabel), selectedAuthors);
  makeFilter("אוספים וסיווגים", [...collections].map((name) => [name, name]).sort(sortByLabel), selectedCollections);
  update();
} catch (error) {
  count.textContent = "";
  document.querySelector("#error").textContent = `לא ניתן לטעון את האוסף: ${error.message}`;
}

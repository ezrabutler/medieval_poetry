import { filterEligibleWorks, matchPartRanges, matchRanges, normalize } from "./search.js";
import { formatPoem } from "./poem.js";
import { openWorkspace } from "./workspace.js";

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
const filterSaveStatus = document.querySelector("#filter-save-status");
const retryFilters = document.querySelector("#retry-filters");
let works = [];
let matching = [];
let annotated = {};
let lineCounts = {};
let visible = 30;
const selectedAuthors = new Set();
let authorFilter;
let preferencesLoaded = false;
let preferencesPending = false;
let preferencesSaving = false;
let preferenceSavePromise = null;

function makeFilter(title, options, selected, filterAvailability = false) {
  const details = document.createElement("details");
  details.className = "filter";
  details.open = true;
  const summary = document.createElement("summary");
  summary.textContent = title;
  details.append(summary);
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = `Search ${title.toLowerCase()}`;
  search.setAttribute("aria-label", `Search ${title.toLowerCase()}`);
  search.dir = "auto";
  details.append(search);
  const list = document.createElement("div");
  list.className = "options";
  const unavailable = document.createElement("div");
  unavailable.hidden = true;
  const unavailableTitle = document.createElement("p");
  unavailableTitle.className = "hint";
  unavailableTitle.textContent = "Selected authors with no matching poems:";
  const unavailableOptions = document.createElement("div");
  unavailable.append(unavailableTitle, unavailableOptions);
  const entries = [];
  function addOption(value, label) {
    const option = document.createElement("label");
    option.className = "option";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = value;
    checkbox.checked = selected.has(value);
    checkbox.disabled = filterAvailability && !preferencesLoaded;
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) selected.add(value);
      else selected.delete(value);
      update();
      if (filterAvailability) saveFilterPreferences();
    });
    const text = document.createElement("span");
    text.textContent = label;
    text.lang = "he";
    text.dir = "rtl";
    option.append(checkbox, text);
    list.append(option);
    entries.push({ value, label, option });
  }
  for (const [value, label] of options) addOption(value, label);
  let available = null;
  function refresh() {
    const needle = normalize(search.value);
    for (let i = 0; i < entries.length; i++) {
      const { value, label, option } = entries[i];
      const eligible = !available || available.has(value);
      const isUnavailableSelection = !eligible && selected.has(value);
      const target = isUnavailableSelection ? unavailableOptions : list;
      if (option.parentElement !== target) {
        const next = entries.slice(i + 1).find((entry) => entry.option.parentElement === target);
        target.insertBefore(option, next?.option ?? null);
      }
      option.hidden = !isUnavailableSelection && (!eligible || !normalize(label).includes(needle));
    }
    unavailable.hidden = !unavailableOptions.children.length;
  }
  search.addEventListener("input", refresh);
  if (filterAvailability) details.append(unavailable);
  details.append(list);
  filters.append(details);
  return {
    setAvailable(values) {
      available = values;
      refresh();
    },
    syncSelection() {
      for (const value of selected) {
        if (!entries.some((entry) => entry.value === value)) addOption(value, `Unavailable author (${value})`);
      }
      for (const { value, option } of entries) option.querySelector("input").checked = selected.has(value);
    },
    setDisabled(disabled) {
      for (const { option } of entries) option.querySelector("input").disabled = disabled;
    },
  };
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
    heading.textContent = "Notes";
    heading.lang = "en";
    heading.dir = "ltr";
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
      dot.setAttribute("aria-label", `Go to note ${match[1]}`);
      dot.title = `Note ${match[1]}`;
      dot.textContent = "●";
      element.append(dot);
    }
  }
  for (const child of node.childNodes) element.append(sourceNode(child, workId));
  if (element !== fragment) fragment.append(element);
  return fragment;
}

function poemContents(work, withHighlights = true, showSource = false) {
  const contents = document.createDocumentFragment();
  const body = document.createElement("div");
  body.className = "poem-text";
  body.lang = "he";
  body.dir = "rtl";
  if (annotated[work.id]) {
    body.classList.add("source-poem");
    const source = new DOMParser().parseFromString(annotated[work.id], "text/html");
    for (const child of source.body.childNodes) body.append(sourceNode(child, work.id));
    if (withHighlights) highlightSource(body, query.value);
  } else {
    highlight(body, formatPoem(work.text), withHighlights ? query.value : "");
  }
  const source = document.createElement("a");
  source.href = `https://benyehuda.org/read/${encodeURIComponent(work.id)}`;
  source.textContent = "View poem on Project Ben-Yehuda";
  source.className = "source-link";
  source.target = "_blank";
  source.rel = "noopener noreferrer";
  contents.append(body);
  if (work.collections.length) {
    const collections = document.createElement("p");
    collections.className = "collections";
    collections.append("Collections: ");
    const names = document.createElement("span");
    names.lang = "he";
    names.dir = "rtl";
    names.textContent = work.collections.join(" · ");
    collections.append(names);
    contents.append(collections);
  }
  const workspaceLink = document.createElement("a");
  workspaceLink.className = "workspace-link";
  workspaceLink.href = `?poem=${encodeURIComponent(work.id)}`;
  workspaceLink.textContent = "Analyze Poem";
  contents.append(workspaceLink);
  if (showSource) contents.append(source);
  return contents;
}

function poemCard(work) {
  const card = document.createElement("article");
  card.className = "poem";
  const heading = document.createElement("h3");
  heading.lang = "he";
  heading.dir = "rtl";
  highlight(heading, work.title, query.value);
  const author = document.createElement("p");
  author.className = "author";
  author.lang = "he";
  author.dir = "rtl";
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
  title.lang = "he";
  title.dir = "rtl";
  highlight(title, work.title, query.value);
  const author = document.createElement("span");
  author.className = "poem-item-author";
  author.lang = "he";
  author.dir = "rtl";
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
  count.textContent = `${matching.length.toLocaleString("en")} ${matching.length === 1 ? "poem" : "poems"}`;
  more.hidden = byAuthor || visible >= matching.length;
  if (!matching.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "No poems found. Try changing your search or filters.";
    results.append(empty);
  }
}

async function loadAnalyzed() {
  const status = document.querySelector("#analyzed-status");
  const list = document.querySelector("#analyzed-list");
  try {
    const response = await fetch("./api/workspaces", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.poemIds)) throw new Error("Invalid analyzed-poem data");
    const byId = new Map(works.map((work) => [String(work.id), work]));
    let missing = 0;
    for (const id of data.poemIds) {
      const work = byId.get(String(id));
      if (!work) {
        missing++;
        continue;
      }
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = `?poem=${encodeURIComponent(work.id)}`;
      link.lang = "he";
      link.dir = "rtl";
      link.textContent = work.title;
      const author = document.createElement("span");
      author.lang = "he";
      author.dir = "rtl";
      author.textContent = work.author;
      item.append(link, document.createTextNode(" — "), author);
      list.append(item);
    }
    status.textContent = missing
      ? `${missing} saved ${missing === 1 ? "poem is" : "poems are"} not in the current collection.`
      : data.poemIds.length ? "" : "No saved analyses yet.";
  } catch (error) {
    status.textContent = `Could not load analyzed poems: ${error.message}`;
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
    lineError.textContent = invalid ? "Enter non-negative whole numbers." : "The minimum must be less than or equal to the maximum.";
    results.replaceChildren();
    count.textContent = "";
    more.hidden = true;
    return;
  }
  lineError.textContent = "";
  const eligible = filterEligibleWorks(works, query.value, lineCounts, minimum, maximum);
  authorFilter?.setAvailable(new Set(eligible.map((work) => work.authorId)));
  matching = selectedAuthors.size ? eligible.filter((work) => selectedAuthors.has(work.authorId)) : eligible;
  render();
}

function currentFilterPreferences() {
  const minimum = minLines.value === "" ? null : Number(minLines.value);
  const maximum = maxLines.value === "" ? null : Number(maxLines.value);
  if (!minLines.validity.valid || !maxLines.validity.valid ||
      (minimum !== null && (!Number.isSafeInteger(minimum) || minimum < 0)) ||
      (maximum !== null && (!Number.isSafeInteger(maximum) || maximum < 0)) ||
      (minimum !== null && maximum !== null && minimum > maximum)) return null;
  return { minLines: minimum, maxLines: maximum, authors: [...selectedAuthors] };
}

async function loadFilterPreferences() {
  filterSaveStatus.textContent = "Loading saved filters...";
  retryFilters.hidden = true;
  try {
    const response = await fetch("./api/filter-preferences", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const validLimit = (value) => value === null || (Number.isSafeInteger(value) && value >= 0);
    if (!data || !validLimit(data.minLines) || !validLimit(data.maxLines) ||
        (data.minLines !== null && data.maxLines !== null && data.minLines > data.maxLines) ||
        !Array.isArray(data.authors) || data.authors.some((id) => typeof id !== "string" || !/^p\d{1,20}$/.test(id)) ||
        new Set(data.authors).size !== data.authors.length) throw new Error("Invalid saved filters");
    minLines.value = data.minLines ?? "";
    maxLines.value = data.maxLines ?? "";
    selectedAuthors.clear();
    for (const id of data.authors) selectedAuthors.add(id);
    authorFilter.syncSelection();
    preferencesLoaded = true;
    minLines.disabled = false;
    maxLines.disabled = false;
    clear.disabled = false;
    authorFilter.setDisabled(false);
    filterSaveStatus.textContent = "";
    update();
  } catch (error) {
    filterSaveStatus.textContent = `Could not load saved filters: ${error.message}`;
    retryFilters.hidden = false;
  }
}

function saveFilterPreferences() {
  if (!preferencesLoaded) return;
  if (!currentFilterPreferences()) {
    preferencesPending = false;
    filterSaveStatus.textContent = "Fix the poem length to save filter choices.";
    retryFilters.hidden = true;
    return;
  }
  preferencesPending = true;
  if (preferencesSaving) return;
  preferenceSavePromise = (async () => {
    preferencesSaving = true;
    retryFilters.hidden = true;
    try {
      while (preferencesPending) {
        preferencesPending = false;
        const preferences = currentFilterPreferences();
        if (!preferences) break;
        filterSaveStatus.textContent = "Saving filter choices...";
        const response = await fetch("./api/filter-preferences", {
          method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(preferences), keepalive: true,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
      }
      filterSaveStatus.textContent = currentFilterPreferences() ? "" : "Fix the poem length to save filter choices.";
    } catch (error) {
      preferencesPending = true;
      filterSaveStatus.textContent = `Could not save filter choices: ${error.message}`;
      retryFilters.hidden = false;
    } finally {
      preferencesSaving = false;
    }
  })();
}

query.addEventListener("input", update);
for (const input of [minLines, maxLines]) input.addEventListener("input", () => {
  update();
  saveFilterPreferences();
});
retryFilters.addEventListener("click", () => {
  if (preferencesLoaded) saveFilterPreferences();
  else loadFilterPreferences();
});
document.addEventListener("click", async (event) => {
  const link = event.target.closest("a");
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
      event.shiftKey || event.altKey || link.target || (!preferencesSaving && !preferencesPending)) return;
  const destination = new URL(link.href, location.href);
  if (destination.origin !== location.origin || !destination.searchParams.has("poem")) return;
  event.preventDefault();
  if (preferenceSavePromise) await preferenceSavePromise;
  if (!preferencesPending) location.assign(destination.href);
});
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
  for (const checkbox of filters.querySelectorAll('input[type="checkbox"]')) checkbox.checked = false;
  for (const search of filters.querySelectorAll('input[type="search"]')) {
    search.value = "";
    search.dispatchEvent(new Event("input"));
  }
  update();
  saveFilterPreferences();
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
    throw new Error("Line-count data is incomplete or invalid");
  }
  annotated = notes;
  lineCounts = counts;
  works = data.works;
  const excluded = data.excluded;
  if (excluded) {
    const unknown = excluded.unavailableProfile + excluded.unknownDate + excluded.authorMismatch;
    document.querySelector("#coverage").textContent =
      `${unknown.toLocaleString("en")} works in the source collection were excluded because author details or death dates could not be verified; this does not establish that they belong to this period.`;
  }
  const authors = new Map(works.map((work) => [work.authorId, work.author]));
  const sortByLabel = (a, b) => a[1].localeCompare(b[1], "he");
  authorFilter = makeFilter("Authors", [...authors].sort(sortByLabel), selectedAuthors, true);
  const poemId = new URL(location.href).searchParams.get("poem");
  if (poemId) {
    const work = works.find((candidate) => String(candidate.id) === poemId);
    document.querySelector("#browse").hidden = true;
    const workspace = document.querySelector("#workspace");
    workspace.hidden = false;
    if (work) openWorkspace(workspace, work, () => poemContents(work, false, true));
    else workspace.textContent = "Poem not found.";
  } else {
    update();
    loadAnalyzed();
    loadFilterPreferences();
  }
} catch (error) {
  count.textContent = "";
  document.querySelector("#error").textContent = `Could not load the collection: ${error.message}`;
}

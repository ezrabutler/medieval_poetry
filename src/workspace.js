function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(text, action) {
  const node = element("button", text, "secondary");
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}

function applyPairHighlights(container, source, pairings, activePair, activeWord) {
  const text = container.textContent;
  const segments = pairings.flatMap((pair, index) => (activePair === null || activePair === index ? pair : [])
    .filter((part, wordIndex) => (activeWord === null || wordIndex === activeWord) &&
      part.source === source && text.slice(part.start, part.end) === part.text)
    .map((part) => ({ ...part, index })));
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  let offset = 0;
  for (const node of nodes) {
    const value = node.textContent;
    const start = offset;
    offset += value.length;
    const boundaries = new Set([0, value.length]);
    for (const part of segments) {
      if (part.start < offset && part.end > start) {
        boundaries.add(Math.max(0, part.start - start));
        boundaries.add(Math.min(value.length, part.end - start));
      }
    }
    const points = [...boundaries].sort((a, b) => a - b);
    if (points.length <= 2 && !segments.some((part) => part.start < offset && part.end > start)) continue;
    const replacement = document.createDocumentFragment();
    for (let i = 0; i < points.length - 1; i++) {
      const piece = value.slice(points[i], points[i + 1]);
      const part = segments.find((item) => item.start < start + points[i + 1] && item.end > start + points[i]);
      if (part) replacement.append(element("mark", piece, `pair-${part.index % 4}`));
      else replacement.append(document.createTextNode(piece));
    }
    node.replaceWith(replacement);
  }
}

function selectedText(container, source, allowPhrase = false) {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) return null;
  if ([...container.querySelectorAll(".footnotes, .note-reference")].some((node) => range.intersectsNode(node))) return null;
  const text = range.cloneContents().textContent;
  if (!text.trim() || text.length > 2000 || (!allowPhrase && /\s/.test(text))) return null;
  const prefix = range.cloneRange();
  prefix.selectNodeContents(container);
  prefix.setEnd(range.startContainer, range.startOffset);
  const start = prefix.cloneContents().textContent.length;
  return { source, start, end: start + text.length, text };
}

export async function openWorkspace(root, work, createPoem) {
  const back = element("a", "Back to poems");
  back.href = "./";
  const heading = element("h2", work.title);
  const author = element("p", work.author, "author");
  heading.lang = author.lang = "he";
  heading.dir = author.dir = "rtl";
  const status = element("p", "Loading workspace...", "workspace-status");
  status.setAttribute("role", "status");
  root.append(back, heading, author, status);
  let state;
  try {
    const response = await fetch(`/api/workspaces/${encodeURIComponent(work.id)}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state = await response.json();
  } catch (error) {
    status.classList.add("workspace-error");
    status.textContent = `Could not load the workspace: ${error.message}`;
    return;
  }

  let changes = 0;
  let savedChanges = 0;
  let pending = [];
  let activePair = null;
  let activeWord = null;
  let activeReference = null;
  let referenceSelection = null;
  const dirty = () => {
    changes++;
    status.classList.remove("workspace-error");
    status.textContent = "You have unsaved changes.";
  };
  window.addEventListener("beforeunload", (event) => {
    if (changes !== savedChanges) event.preventDefault();
  });

  const columns = element("div", undefined, "workspace-columns");
  const poemPanel = element("section", undefined, "workspace-panel");
  const translationPanel = element("section", undefined, "workspace-panel");
  poemPanel.append(element("h3", "Poem"));
  const poemContent = element("div");
  poemPanel.append(poemContent);
  translationPanel.append(element("h3", "Translation"));
  const translation = document.createElement("textarea");
  translation.value = state.translation;
  translation.dir = "auto";
  translation.maxLength = 200000;
  translation.setAttribute("aria-label", "Manual translation");
  const previewLabel = element("p", "Select words for a pairing in this translation preview:");
  const preview = element("div", undefined, "translation-preview");
  preview.dir = "auto";
  translationPanel.append(translation, previewLabel, preview);
  columns.append(poemPanel, translationPanel);
  const pairingPanel = element("section");
  pairingPanel.append(element("h3", "Word pairings"), element("p", "Select each word in the poem or translation preview and add it to the pairing. Save the pairing, then enter a separate meaning for each word. Choose two to four words."));
  const pendingText = element("p");
  const addSelection = button("Add selected word", () => {
    const selected = selectedText(poemContent.querySelector(".poem-text"), "poem") || selectedText(preview, "translation");
    if (!selected) {
      status.classList.add("workspace-error");
      status.textContent = "Select one word in the poem or translation preview, without spaces or a footnote.";
      return;
    }
    if (pending.length === 4) {
      status.classList.add("workspace-error");
      status.textContent = "A pairing can contain up to four words.";
      return;
    }
    pending.push(selected);
    pendingText.textContent = `Selected words: ${pending.map((part) => part.text).join(" · ")}`;
    status.textContent = "";
    status.classList.remove("workspace-error");
  });
  addSelection.addEventListener("mousedown", (event) => event.preventDefault());
  const addPair = button("Save pairing", () => {
    if (pending.length < 2) {
      status.classList.add("workspace-error");
      status.textContent = "Select at least two words.";
      return;
    }
    state.pairings.push(pending);
    pending = [];
    pendingText.textContent = "";
    dirty();
    render();
  });
  const clearPending = button("Clear selection", () => {
    pending = [];
    pendingText.textContent = "";
  });
  const showAll = button("Show all pairings", () => {
    activePair = null;
    activeWord = null;
    activeReference = null;
    render();
  });
  const pairingActions = element("div", undefined, "workspace-actions");
  pairingActions.append(addSelection, addPair, clearPending, showAll);
  const pairingList = element("ol", undefined, "workspace-list");
  pairingPanel.append(pairingActions, pendingText, pairingList);

  const referencesPanel = element("section");
  referencesPanel.append(element("h3", "Biblical references"));
  referencesPanel.append(element("p", "Select a word or phrase in the poem, then attach it to the reference."));
  const selectedReferenceText = element("p");
  const selectReference = button("Use selected poem text", () => {
    const selection = selectedText(poemContent.querySelector(".poem-text"), "poem", true);
    if (!selection) {
      status.classList.add("workspace-error");
      status.textContent = "Select a word or phrase in the poem, without a footnote.";
      return;
    }
    referenceSelection = selection;
    selectedReferenceText.replaceChildren("Selected text: ", element("bdi", selection.text));
    status.classList.remove("workspace-error");
    status.textContent = "";
  });
  selectReference.addEventListener("mousedown", (event) => event.preventDefault());
  const referenceInput = document.createElement("input");
  referenceInput.type = "text";
  referenceInput.maxLength = 2000;
  referenceInput.placeholder = "Reference";
  referenceInput.setAttribute("aria-label", "Biblical reference");
  referenceInput.dir = "auto";
  const referenceList = element("ul", undefined, "workspace-list");
  const addReference = button("Add reference", () => {
    const value = referenceInput.value.trim();
    if (!value) {
      status.classList.add("workspace-error");
      status.textContent = "Enter a reference.";
      return;
    }
    if (!referenceSelection) {
      status.classList.add("workspace-error");
      status.textContent = "Select the referenced word or phrase in the poem first.";
      return;
    }
    state.references.push({ citation: value, selection: referenceSelection });
    referenceSelection = null;
    selectedReferenceText.replaceChildren();
    referenceInput.value = "";
    dirty();
    render();
  });
  referencesPanel.append(selectReference, selectedReferenceText, referenceInput, addReference, referenceList);

  const tanakhPanel = element("section", undefined, "tanakh-search");
  tanakhPanel.append(element("h3", "Search the Tanakh"),
    element("p", "Search for a Hebrew word with or without vowel marks. Choose how broadly to search."));
  const tanakhForm = document.createElement("form");
  const tanakhInput = document.createElement("input");
  tanakhInput.type = "search";
  tanakhInput.placeholder = "Hebrew word";
  tanakhInput.setAttribute("aria-label", "Hebrew word to find in the Tanakh");
  tanakhInput.dir = "rtl";
  const modeLabel = element("label", "Match: ");
  const mode = document.createElement("select");
  mode.setAttribute("aria-label", "Tanakh search match");
  for (const [value, label] of [["exact", "Exact"], ["containing", "Containing the word"],
    ["dictionary", "BDB word forms"], ["jastrow", "Jastrow word forms"], ["all", "All of these"]]) {
    const option = element("option", label);
    option.value = value;
    mode.append(option);
  }
  mode.value = "all";
  modeLabel.append(mode);
  const translationLabel = element("label", "English translation: ");
  const translationSelect = document.createElement("select");
  translationSelect.setAttribute("aria-label", "Biblical translation");
  for (const [value, label] of [["", "None"], ["jps1917", "JPS 1917"], ["jps1985", "JPS 1985"]]) {
    const option = element("option", label);
    option.value = value;
    translationSelect.append(option);
  }
  translationLabel.append(translationSelect);
  const submit = element("button", "Search Tanakh", "secondary");
  submit.type = "submit";
  tanakhForm.append(tanakhInput, modeLabel, translationLabel, submit);
  const usePoemWord = button("Search selected poem word", () => {
    const selected = selectedText(poemContent.querySelector(".poem-text"), "poem");
    if (!selected) {
      tanakhStatus.textContent = "Select one word in the poem first.";
      return;
    }
    tanakhInput.value = selected.text;
    tanakhForm.requestSubmit();
  });
  usePoemWord.addEventListener("mousedown", (event) => event.preventDefault());
  const tanakhStatus = element("p", "", "tanakh-status");
  tanakhStatus.setAttribute("role", "status");
  const tanakhResults = element("ol", undefined, "tanakh-results");
  const moreResults = button("Show more verses", () => showResults());
  moreResults.hidden = true;
  const credit = element("p", undefined, "hint");
  const sefaria = element("a", "Sefaria Export");
  sefaria.href = "https://github.com/Sefaria/Sefaria-Export";
  credit.append("Hebrew text: public-domain Tanach with Nikkud from ", sefaria, ".");
  const translationCredit = element("p", undefined, "hint");
  const jps = element("a", "Jewish Publication Society");
  jps.href = "https://jps.org/books/tanakh-the-holy-scriptures-blue/";
  const license = element("a", "CC BY-NC");
  license.href = "https://creativecommons.org/licenses/by-nc/4.0/";
  translationCredit.append("Translations via Sefaria: JPS 1917 is public domain; JPS 1985, © ",
    jps, ", is licensed ", license, " (noncommercial).");
  const dictionaryDetails = document.createElement("details");
  dictionaryDetails.append(element("summary", "BDB and Jastrow dictionary entries"));
  const dictionaryContent = element("div");
  dictionaryDetails.append(dictionaryContent);
  tanakhPanel.append(tanakhForm, usePoemWord, tanakhStatus, tanakhResults, moreResults,
    element("p", "Dictionary word forms are Sefaria's headword associations. Its BDB associations are derived from BDB Augmented Strong (Open Scriptures). Jastrow covers rabbinic Hebrew and Aramaic. These associations are not a complete list of all words derived from a root.", "hint"),
    dictionaryDetails, credit, translationCredit);
  let translationsPromise;
  let translations;
  let currentQuery = "";
  let dictionaryEntries = [];
  let dictionaryRequest = 0;
  let translationRequest = 0;
  const worker = new Worker("/src/tanakh-worker.js", { type: "module" });
  let searchNumber = 0;
  let results = [];
  let shown = 0;
  function showResults() {
    const next = results.slice(shown, shown + 30);
    for (const result of next) {
      const item = element("li");
      item.append(element("strong", `${result.book} ${result.chapter}:${result.verse}`));
      const text = element("p");
      text.lang = "he";
      text.dir = "rtl";
      let offset = 0;
      for (const match of result.matches) {
        text.append(document.createTextNode(result.text.slice(offset, match.start)));
        text.append(element("mark", result.text.slice(match.start, match.end)));
        offset = match.end;
      }
      text.append(document.createTextNode(result.text.slice(offset)));
      item.append(text);
      if (result.note) {
        const note = element("p", undefined, "hint");
        note.lang = "he";
        note.dir = "rtl";
        note.append(document.createTextNode("["));
        let noteOffset = 0;
        for (const match of result.noteMatches) {
          note.append(document.createTextNode(result.note.slice(noteOffset, match.start)));
          note.append(element("mark", result.note.slice(match.start, match.end)));
          noteOffset = match.end;
        }
        note.append(document.createTextNode(result.note.slice(noteOffset) + "]"));
        item.append(note);
      }
      if (translationSelect.value) {
        const english = translations?.[translationSelect.value]?.[result.book]?.[result.chapter - 1]?.[result.verse - 1];
        const translation = element("p", english || (translations ? "Translation unavailable for this verse." : "Loading translation…"), "tanakh-translation");
        translation.lang = "en";
        translation.dir = "ltr";
        item.append(translation);
      }
      tanakhResults.append(item);
    }
    shown += next.length;
    moreResults.hidden = shown >= results.length;
  }
  function redrawResults() {
    const count = shown;
    shown = 0;
    tanakhResults.replaceChildren();
    while (shown < count && shown < results.length) showResults();
  }
  translationSelect.addEventListener("change", async () => {
    const current = ++translationRequest;
    if (!translationSelect.value) {
      redrawResults();
      return;
    }
    redrawResults();
    try {
      if (!translationsPromise) {
        translationsPromise = fetch("/data/tanakh-translations.json").then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.json();
        }).catch((error) => { translationsPromise = null; throw error; });
      }
      translations = await translationsPromise;
      if (current === translationRequest) redrawResults();
    } catch (error) {
      if (current === translationRequest) {
        translationSelect.value = "";
        redrawResults();
        tanakhStatus.textContent = `Translation failed to load: ${error.message}`;
      }
    }
  });
  function renderDictionary() {
    if (!dictionaryDetails.open || !currentQuery) return;
    const current = ++dictionaryRequest;
    dictionaryContent.textContent = "Loading dictionary…";
    worker.postMessage({ type: "dictionary", id: current, query: currentQuery, entries: dictionaryEntries });
  }
  dictionaryDetails.addEventListener("toggle", renderDictionary);
  worker.addEventListener("message", ({ data }) => {
    if (data.type === "dictionary") {
      if (data.id !== dictionaryRequest) return;
      if (data.error) {
        dictionaryContent.textContent = `Dictionary failed to load: ${data.error}`;
        return;
      }
      dictionaryContent.replaceChildren();
      if (!data.entries.length) dictionaryContent.textContent = "No matching dictionary entries.";
      const appendSenses = (senses, parent) => {
        for (const sense of senses || []) {
          const label = [sense.num, sense.form].filter(Boolean).join(" ");
          if (label) parent.append(element("strong", label + " "));
          if (sense.definition) {
            const plain = new DOMParser().parseFromString(sense.definition, "text/html").body.textContent;
            parent.append(element("p", plain));
          }
          appendSenses(sense.senses, parent);
        }
      };
      for (const entry of data.entries) {
        const section = element("section");
        section.append(element("h4", `${entry.headword} (${entry.parent_lexicon})`));
        appendSenses(entry.content?.senses, section);
        dictionaryContent.append(section);
      }
      return;
    }
    if (data.id !== searchNumber) return;
    if (data.error) {
      tanakhStatus.textContent = `Search failed: ${data.error}`;
      return;
    }
    results = data.results;
    dictionaryEntries = data.entries;
    shown = 0;
    tanakhStatus.textContent = `${results.length.toLocaleString()} matching verses.`;
    showResults();
    renderDictionary();
  });
  worker.addEventListener("error", () => { tanakhStatus.textContent = "Search failed: the search worker could not start."; });
  tanakhForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const current = ++searchNumber;
    const query = tanakhInput.value;
    currentQuery = query;
    dictionaryEntries = [];
    dictionaryRequest++;
    dictionaryContent.textContent = "Searching…";
    tanakhStatus.textContent = "Searching...";
    tanakhResults.replaceChildren();
    moreResults.hidden = true;
    results = [];
    shown = 0;
    worker.postMessage({ type: "search", id: current, query, mode: mode.value });
  });

  const save = button("Save workspace", async () => {
    save.disabled = true;
    const version = changes;
    const payload = JSON.stringify(state);
    status.classList.remove("workspace-error");
    status.textContent = "Saving...";
    try {
      const response = await fetch(`/api/workspaces/${encodeURIComponent(work.id)}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: payload,
      });
      if (response.status === 409) throw new Error("This workspace changed on another device. Copy your work before reloading so you do not overwrite those changes.");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result = await response.json();
      state.revision = result.revision;
      savedChanges = version;
      status.textContent = changes === savedChanges ? "Workspace saved." : "An earlier version was saved; you have more unsaved changes.";
    } catch (error) {
      status.classList.add("workspace-error");
      status.textContent = `Save failed: ${error.message}`;
    } finally {
      save.disabled = false;
    }
  });
  translation.addEventListener("input", () => {
    state.translation = translation.value;
    dirty();
    render();
  });
  root.append(columns, pairingPanel, referencesPanel, tanakhPanel, save);

  function render() {
    renderTexts();
    const body = poemContent.querySelector(".poem-text");
    pairingList.replaceChildren();
    state.pairings.forEach((pair, index) => {
      const item = element("li");
      const label = element("span", pair.map((part) => part.text).join(" · "), `pair-${index % 4}`);
      const stale = pair.some((part) => (part.source === "poem" ? body.textContent : state.translation).slice(part.start, part.end) !== part.text);
      item.append(label);
      label.dir = "auto";
      if (stale) item.append(document.createTextNode(" — The location changed; recreate this pairing."));
      item.append(button("Highlight pairing", () => {
        activePair = index;
        activeWord = null;
        activeReference = null;
        renderTexts();
      }));
      item.append(button("Delete", () => {
        state.pairings.splice(index, 1);
        activePair = null;
        activeWord = null;
        activeReference = null;
        dirty();
        render();
      }));
      const words = element("ol", undefined, "pairing-words");
      pair.forEach((part, wordIndex) => {
        const row = element("li", undefined, "pairing-word");
        const field = element("label");
        const word = element("bdi", part.text);
        field.append(`Meaning of word ${wordIndex + 1} (${part.source}): `, word);
        const meaning = document.createElement("input");
        meaning.type = "text";
        meaning.dir = "auto";
        meaning.maxLength = 2000;
        meaning.value = part.meaning ?? "";
        meaning.placeholder = "Enter meaning";
        meaning.addEventListener("input", () => {
          part.meaning = meaning.value;
          dirty();
        });
        field.append(meaning);
        row.append(field, button("Highlight word in poem or translation", () => {
          activePair = index;
          activeWord = wordIndex;
          activeReference = null;
          renderTexts();
          const target = part.source === "poem" ? poemContent : preview;
          target.querySelector("mark")?.scrollIntoView({ block: "nearest" });
        }));
        words.append(row);
      });
      item.append(words);
      pairingList.append(item);
    });
    referenceList.replaceChildren();
    state.references.forEach((reference, index) => {
      const citation = typeof reference === "string" ? reference : reference.citation;
      const item = element("li");
      const citationText = element("bdi", citation);
      item.append(citationText);
      if (typeof reference === "string") {
        item.append(document.createTextNode(" — No poem text attached."));
        const attach = button("Attach selected poem text", () => {
          const selection = selectedText(poemContent.querySelector(".poem-text"), "poem", true);
          if (!selection) {
            status.classList.add("workspace-error");
            status.textContent = "Select a word or phrase in the poem, without a footnote.";
            return;
          }
          state.references[index] = { citation, selection };
          dirty();
          render();
        });
        attach.addEventListener("mousedown", (event) => event.preventDefault());
        item.append(attach);
      } else {
        const selection = reference.selection;
        item.append(document.createTextNode(" — "), element("bdi", selection.text));
        if (body.textContent.slice(selection.start, selection.end) !== selection.text) {
          item.append(document.createTextNode(" — The location changed; add this reference again."));
        }
        item.append(button("Show referenced text", () => {
          activeReference = index;
          renderTexts();
          poemContent.querySelector("mark")?.scrollIntoView({ block: "nearest" });
        }));
      }
      item.append(button("Delete", () => {
        state.references.splice(index, 1);
        activeReference = null;
        dirty();
        render();
      }));
      referenceList.append(item);
    });
  }

  function renderTexts() {
    poemContent.replaceChildren(createPoem());
    poemContent.querySelector(".workspace-link")?.remove();
    const body = poemContent.querySelector(".poem-text");
    preview.textContent = state.translation;
    if (activeReference !== null) {
      const reference = state.references[activeReference];
      if (reference && typeof reference !== "string") {
        applyPairHighlights(body, "poem", [[reference.selection]], 0, 0);
      }
    } else {
      applyPairHighlights(body, "poem", state.pairings, activePair, activeWord);
      applyPairHighlights(preview, "translation", state.pairings, activePair, activeWord);
    }
  }
  render();
  status.textContent = "";
}

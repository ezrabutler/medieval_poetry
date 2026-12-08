export function normalize(value) {
  return value.normalize("NFD")
    .replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]/g, "")
    .replace(/[\u200c-\u200f\u202a-\u202e]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function matchRanges(text, query) {
  const needle = normalize(query);
  if (!needle) return [];

  let normalized = "";
  const offsets = [];
  for (const match of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    const start = match.index;
    const end = start + match[0].length;
    const part = match[0].normalize("NFD")
      .replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]/g, "")
      .replace(/[\u200c-\u200f\u202a-\u202e]/g, "");
    for (const character of part) {
      if (/\s/u.test(character)) {
        if (!normalized) continue;
        if (normalized.endsWith(" ")) {
          offsets[offsets.length - 1].end = end;
          continue;
        }
        normalized += " ";
        offsets.push({ start, end });
      } else {
        normalized += character;
        for (let i = 0; i < character.length; i++) offsets.push({ start, end });
      }
    }
  }
  if (normalized.endsWith(" ")) {
    normalized = normalized.slice(0, -1);
    offsets.pop();
  }
  normalized = normalized.toLowerCase();

  const ranges = [];
  let position = 0;
  while ((position = normalized.indexOf(needle, position)) !== -1) {
    const range = { start: offsets[position].start, end: offsets[position + needle.length - 1].end };
    const previous = ranges[ranges.length - 1];
    if (previous && range.start < previous.end) previous.end = Math.max(previous.end, range.end);
    else ranges.push(range);
    position += needle.length;
  }
  return ranges;
}

export function matchPartRanges(parts, query) {
  const ranges = matchRanges(parts.join(""), query);
  let position = 0;
  let rangeIndex = 0;
  return parts.map((part) => {
    if (!part.length) return [];
    const end = position + part.length;
    while (rangeIndex < ranges.length && ranges[rangeIndex].end <= position) rangeIndex++;
    const matches = [];
    for (let i = rangeIndex; i < ranges.length && ranges[i].start < end; i++) {
      matches.push({ start: Math.max(ranges[i].start, position) - position, end: Math.min(ranges[i].end, end) - position });
    }
    position = end;
    return matches;
  });
}

export function filterWorks(works, query, authors, collections) {
  const needle = normalize(query);
  return works.filter((work) => {
    if (authors.size && !authors.has(work.authorId)) return false;
    if (collections.size && !work.collections.some((name) => collections.has(name))) return false;
    return !needle || normalize(`${work.title} ${work.author} ${work.text.replace(/&nbsp;/g, " ")}`).includes(needle);
  });
}

export function filterByLineCount(works, counts, minimum, maximum) {
  return works.filter((work) =>
    (minimum === null || counts[work.id] >= minimum) &&
    (maximum === null || counts[work.id] <= maximum)
  );
}

export function filterEligibleWorks(works, query, counts, minimum, maximum) {
  const eligible = filterWorks(works, query, new Set(), new Set());
  return minimum === null && maximum === null
    ? eligible
    : filterByLineCount(eligible, counts, minimum, maximum);
}

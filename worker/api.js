function json(body, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function validSelection(selection) {
  return selection && ["poem", "translation"].includes(selection.source) &&
    Number.isSafeInteger(selection.start) && selection.start >= 0 &&
    Number.isSafeInteger(selection.end) && selection.end > selection.start &&
    typeof selection.text === "string" && selection.text.length <= 2000 &&
    selection.text.length === selection.end - selection.start &&
    (selection.meaning === undefined || (typeof selection.meaning === "string" && selection.meaning.length <= 2000));
}

function validWorkspace(workspace) {
  return workspace && typeof workspace.translation === "string" && workspace.translation.length <= 200000 &&
    Number.isSafeInteger(workspace.revision) && workspace.revision >= 0 &&
    Array.isArray(workspace.pairings) && workspace.pairings.length <= 1000 &&
    workspace.pairings.every((pair) => Array.isArray(pair) && pair.length >= 2 && pair.length <= 4 && pair.every(validSelection)) &&
    Array.isArray(workspace.references) && workspace.references.length <= 1000 &&
    workspace.references.every((reference) => {
      if (typeof reference === "string") return reference.trim() && reference.length <= 2000;
      return reference && typeof reference.citation === "string" && reference.citation.trim() &&
        reference.citation.length <= 2000 && validSelection(reference.selection) && reference.selection.source === "poem";
    });
}

function validFilterPreferences(value) {
  const validLimit = (limit) => limit === null || (Number.isSafeInteger(limit) && limit >= 0);
  return value && validLimit(value.minLines) && validLimit(value.maxLines) &&
    (value.minLines === null || value.maxLines === null || value.minLines <= value.maxLines) &&
    Array.isArray(value.authors) && value.authors.length <= 1000 &&
    value.authors.every((id) => typeof id === "string" && /^p\d{1,20}$/.test(id)) &&
    new Set(value.authors).size === value.authors.length;
}

async function filterPreferencesApi(request, url, db) {
  if (request.method === "GET") {
    const row = await db.prepare("SELECT min_lines, max_lines, authors_json FROM filter_preferences WHERE id = ?").bind(1).first();
    return json(row ? { minLines: row.min_lines, maxLines: row.max_lines, authors: JSON.parse(row.authors_json) }
      : { minLines: null, maxLines: null, authors: [] });
  }
  if (request.method !== "PUT") return json({ error: "Method not allowed" }, 405);
  if (request.headers.get("origin") !== url.origin ||
      !request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return json({ error: "Invalid request origin or content type" }, 403);
  }
  let preferences;
  try {
    preferences = await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "Invalid JSON" }, 400);
    throw error;
  }
  if (!validFilterPreferences(preferences)) return json({ error: "Invalid filter preferences" }, 400);
  await db.prepare(
    "INSERT INTO filter_preferences (id, min_lines, max_lines, authors_json) VALUES (1, ?, ?, ?) " +
    "ON CONFLICT(id) DO UPDATE SET min_lines = excluded.min_lines, max_lines = excluded.max_lines, authors_json = excluded.authors_json RETURNING id"
  ).bind(preferences.minLines, preferences.maxLines, JSON.stringify(preferences.authors)).first();
  return json({ saved: true });
}

export async function workspaceApi(request, db) {
  const url = new URL(request.url);
  if (url.pathname === "/api/filter-preferences") return filterPreferencesApi(request, url, db);
  if (url.pathname === "/api/workspaces") {
    if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
    const result = await db.prepare(
      "SELECT poem_id FROM workspaces WHERE TRIM(translation) <> '' OR json_array_length(pairings) > 0 OR json_array_length(references_json) > 0 ORDER BY poem_id"
    ).all();
    return json({ poemIds: result.results.map((row) => row.poem_id) });
  }
  const match = /^\/api\/workspaces\/(\d+)$/.exec(url.pathname);
  if (!match) return json({ error: "Not found" }, 404);
  if (request.method === "GET") {
    const row = await db.prepare("SELECT translation, pairings, references_json, revision FROM workspaces WHERE poem_id = ?").bind(match[1]).first();
    return json(row ? {
      translation: row.translation,
      pairings: JSON.parse(row.pairings),
      references: JSON.parse(row.references_json),
      revision: row.revision,
    } : { translation: "", pairings: [], references: [], revision: 0 });
  }
  if (request.method !== "PUT") return json({ error: "Method not allowed" }, 405);
  if (request.headers.get("origin") !== url.origin ||
      !request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return json({ error: "Invalid request origin or content type" }, 403);
  }
  let workspace;
  try {
    workspace = await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "Invalid JSON" }, 400);
    throw error;
  }
  if (!validWorkspace(workspace)) return json({ error: "Invalid workspace" }, 400);
  const values = [workspace.translation, JSON.stringify(workspace.pairings), JSON.stringify(workspace.references)];
  const result = workspace.revision === 0
    ? await db.prepare(
      "INSERT OR IGNORE INTO workspaces (poem_id, translation, pairings, references_json, revision) VALUES (?, ?, ?, ?, 1) RETURNING revision"
    ).bind(match[1], ...values).first()
    : await db.prepare(
      "UPDATE workspaces SET translation = ?, pairings = ?, references_json = ?, revision = revision + 1 WHERE poem_id = ? AND revision = ? RETURNING revision"
    ).bind(...values, match[1], workspace.revision).first();
  return result ? json({ revision: result.revision }) : json({ error: "Workspace changed on another device" }, 409);
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { workspaceApi } from "../worker/api.js";
import worker from "../worker/index.js";

async function database() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile("migrations/0001_workspace.sql", "utf8"));
  sqlite.exec(await readFile("migrations/0002_filter_preferences.sql", "utf8"));
  return {
    prepare(sql) {
      return {
        async all() { return { results: sqlite.prepare(sql).all() }; },
        bind(...values) { return { async first() { return sqlite.prepare(sql).get(...values) ?? null; } }; },
      };
    },
    close() { sqlite.close(); },
  };
}

test("saves and restores shared poem-length and author preferences", async () => {
  const db = await database();
  const path = "/api/filter-preferences";
  try {
    assert.deepEqual(await (await workspaceApi(request(path), db)).json(),
      { minLines: null, maxLines: null, authors: [] });
    const preferences = { minLines: 2, maxLines: 5, authors: ["p20", "p1537"] };
    assert.equal((await workspaceApi(request(path, "PUT", preferences), db)).status, 200);
    assert.deepEqual(await (await workspaceApi(request(path), db)).json(), preferences);
    assert.equal((await workspaceApi(request(path, "PUT", { minLines: null, maxLines: null, authors: [] }), db)).status, 200);
    assert.deepEqual(await (await workspaceApi(request(path), db)).json(),
      { minLines: null, maxLines: null, authors: [] });
    for (const invalid of [
      { ...preferences, minLines: 6 },
      { ...preferences, maxLines: -1 },
      { ...preferences, authors: ["p20", "p20"] },
      { ...preferences, authors: ["bad"] },
    ]) assert.equal((await workspaceApi(request(path, "PUT", invalid), db)).status, 400);
    assert.equal((await workspaceApi(request(path, "PUT", preferences, "https://other.example"), db)).status, 403);
    assert.equal((await workspaceApi(request(path, "POST", preferences), db)).status, 405);
  } finally {
    db.close();
  }
});

function request(path, method = "GET", data, origin = "http://localhost") {
  return new Request(`http://localhost${path}`, {
    method,
    headers: method === "PUT" ? { "Content-Type": "application/json", Origin: origin } : {},
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
}

test("saves groups of up to four words and rejects stale updates", async () => {
  const db = await database();
  try {
    const path = "/api/workspaces/123";
    const empty = await (await workspaceApi(request(path), db)).json();
    assert.deepEqual(empty, { translation: "", pairings: [], references: [], revision: 0 });
    const part = (source, text) => ({ source, start: 0, end: text.length, text });
    const workspace = {
      ...empty, translation: "word", references: ["בראשית א:א"],
      pairings: [[part("poem", "א"), part("poem", "ב"), part("poem", "ג"), part("translation", "word")]],
    };
    const first = await workspaceApi(request(path, "PUT", workspace), db);
    assert.equal(first.status, 200);
    assert.equal((await first.json()).revision, 1);
    assert.deepEqual(await (await workspaceApi(request(path), db)).json(), { ...workspace, revision: 1 });
    assert.equal((await workspaceApi(request(path, "PUT", workspace), db)).status, 409);
    workspace.revision = 1;
    workspace.translation = "revised";
    assert.equal((await workspaceApi(request(path, "PUT", workspace), db)).status, 200);
    assert.equal((await (await workspaceApi(request(path), db)).json()).revision, 2);
    workspace.pairings[0].push(part("poem", "ד"));
    workspace.revision = 2;
    assert.equal((await workspaceApi(request(path, "PUT", workspace), db)).status, 400);
    assert.equal((await workspaceApi(request(path, "PUT", workspace, "https://other.example"), db)).status, 403);
    assert.equal((await workspaceApi(request("/api/workspaces/999", "PUT", { ...workspace, pairings: [] }), db)).status, 409);
  } finally {
    db.close();
  }
});

test("lists only poems with saved analysis", async () => {
  const db = await database();
  try {
    const empty = { revision: 0, translation: "  ", pairings: [], references: [] };
    const word = { source: "poem", start: 0, end: 1, text: "א" };
    for (const [id, content] of [
      ["1", empty],
      ["2", { ...empty, translation: "translated" }],
      ["3", { ...empty, pairings: [[word, word]] }],
      ["4", { ...empty, references: ["Genesis 1:1"] }],
    ]) {
      assert.equal((await workspaceApi(request(`/api/workspaces/${id}`, "PUT", content), db)).status, 200);
    }
    const response = await workspaceApi(request("/api/workspaces"), db);
    assert.deepEqual(await response.json(), { poemIds: ["2", "3", "4"] });
    assert.equal((await workspaceApi(request("/api/workspaces", "PUT", empty), db)).status, 405);
  } finally {
    db.close();
  }
});

test("stores per-word meanings and references anchored to poem text while preserving older entries", async () => {
  const db = await database();
  try {
    const path = "/api/workspaces/456";
    const word = { source: "poem", start: 0, end: 3, text: "אבג" };
    const workspace = {
      revision: 0, translation: "", pairings: [[word, { ...word, start: 4, end: 7 }]],
      references: ["Genesis 1:1"],
    };
    assert.equal((await workspaceApi(request(path, "PUT", workspace), db)).status, 200);
    workspace.revision = 1;
    workspace.pairings[0][0].meaning = "first meaning";
    workspace.pairings[0][1].meaning = "second meaning";
    workspace.references.push({
      citation: "Psalms 1:1",
      selection: { source: "poem", start: 0, end: 7, text: "אבג אבג" },
    });
    assert.equal((await workspaceApi(request(path, "PUT", workspace), db)).status, 200);
    assert.deepEqual(await (await workspaceApi(request(path), db)).json(), { ...workspace, revision: 2 });
    workspace.revision = 2;
    workspace.references[1].selection.source = "translation";
    assert.equal((await workspaceApi(request(path, "PUT", workspace), db)).status, 400);
    workspace.references[1].selection.source = "poem";
    workspace.pairings[0][0].meaning = "x".repeat(2001);
    assert.equal((await workspaceApi(request(path, "PUT", workspace), db)).status, 400);
  } finally {
    db.close();
  }
});

test("private worker verifies Access identity and rejects unconfigured, unsigned or wrong users", async () => {
  const req = new Request("https://poems.example/");
  assert.equal((await worker.fetch(req, {})).status, 503);
  const env = {
    TEAM_DOMAIN: "https://test.cloudflareaccess.com", POLICY_AUD: "audience", ALLOWED_EMAIL: "owner@example.com",
    ASSETS: { fetch: async () => new Response("private asset") },
  };
  assert.equal((await worker.fetch(req, env)).status, 403);
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const key = { ...await exportJWK(publicKey), kid: "test-key", alg: "RS256", use: "sig" };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ keys: [key] });
  try {
    async function token(email, expiration = true) {
      let jwt = new SignJWT({ email }).setProtectedHeader({ alg: "RS256", kid: "test-key" })
        .setIssuer(env.TEAM_DOMAIN).setAudience(env.POLICY_AUD);
      if (expiration) jwt = jwt.setExpirationTime("5m");
      return jwt.sign(privateKey);
    }
    const authenticated = (value) => new Request(req.url, { headers: { "cf-access-jwt-assertion": value } });
    assert.equal((await worker.fetch(authenticated(await token("owner@example.com")), env)).status, 200);
    assert.equal((await worker.fetch(authenticated(await token("other@example.com")), env)).status, 403);
    assert.equal((await worker.fetch(authenticated(await token("owner@example.com", false)), env)).status, 403);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { workspaceApi } from "../worker/api.js";

const root = resolve(".");
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8" };
const files = new Set(["/index.html", "/style.css", "/src/app.js", "/src/workspace.js", "/src/search.js", "/src/tanakh.js", "/src/tanakh-worker.js", "/src/poem.js", "/data/poems.json", "/data/footnotes.json", "/data/line-counts.json", "/data/tanakh.json", "/data/bdb.json", "/data/bdb-forms.json", "/data/jastrow-forms.json", "/data/jastrow-1.json", "/data/jastrow-2.json", "/data/jastrow-3.json", "/data/tanakh-translations.json"]);
const port = Number(process.env.PORT || 3000);
await mkdir(".local", { recursive: true });
const sqlite = new DatabaseSync(".local/workspaces.sqlite");
sqlite.exec(await readFile("migrations/0001_workspace.sql", "utf8"));
sqlite.exec(await readFile("migrations/0002_filter_preferences.sql", "utf8"));
const db = {
  prepare(query) {
    return {
      async all() { return { results: sqlite.prepare(query).all() }; },
      bind(...values) {
        return { async first() { return sqlite.prepare(query).get(...values) ?? null; } };
      },
    };
  },
};
createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    if (pathname.startsWith("/api/")) {
      const body = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 1024 * 1024) {
          res.writeHead(413).end("Request too large");
          return;
        }
        body.push(chunk);
      }
      const request = new Request(`http://${req.headers.host}${req.url}`, {
        method: req.method,
        headers: req.headers,
        ...(body.length ? { body: Buffer.concat(body) } : {}),
      });
      const response = await workspaceApi(request, db);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    const path = pathname === "/" ? "/index.html" : pathname;
    if (!files.has(path)) {
      res.writeHead(404).end("Not found");
      return;
    }
    const file = resolve(root, `.${path}`);
    const data = await readFile(file);
    res.writeHead(200, { "Content-Type": types[extname(file)] || "application/octet-stream" }).end(data);
  } catch (error) {
    if (error.code === "ENOENT") res.writeHead(404).end("Not found");
    else {
      console.error(error);
      res.writeHead(500).end("Server error");
    }
  }
}).listen(port, "127.0.0.1", () => console.log(`http://localhost:${port}`));

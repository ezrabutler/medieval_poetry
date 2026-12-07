import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";

const root = resolve(".");
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8" };
const files = new Set(["/index.html", "/style.css", "/src/app.js", "/src/search.js", "/src/poem.js", "/data/poems.json", "/data/footnotes.json", "/data/line-counts.json"]);
const port = Number(process.env.PORT || 3000);
createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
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

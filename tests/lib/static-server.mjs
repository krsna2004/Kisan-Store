// Minimal static file server that mimics GitHub Pages for local testing.
//   - "/dir/"  -> dir/index.html
//   - "/dir"   -> 301 to "/dir/" when dir/index.html exists
//   - "/page"  -> page.html when it exists (GitHub Pages serves extensionless .html)
//   - missing  -> 404 (serves 404.html when present)
//   - text responses are gzip-compressed when the client accepts it, like GitHub Pages
//
// Usage (CLI):  node tests/lib/static-server.mjs [port] [root]
// Usage (API):  const server = await startServer({ root, port });  server.close();
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".yml": "text/plain; charset=utf-8"
};

function isFile(file) {
  try { return fs.statSync(file).isFile(); } catch { return false; }
}

export function resolveRequest(root, urlPath) {
  let pathname;
  try {
    pathname = decodeURIComponent(urlPath.split("?")[0].split("#")[0]);
  } catch {
    return { status: 400 };
  }
  const target = path.normalize(path.join(root, pathname));
  if (!target.startsWith(path.resolve(root))) return { status: 403 };

  if (pathname.endsWith("/")) {
    const index = path.join(target, "index.html");
    return isFile(index) ? { status: 200, file: index } : { status: 404 };
  }
  if (isFile(target)) return { status: 200, file: target };
  if (isFile(path.join(target, "index.html"))) {
    return { status: 301, location: pathname + "/" + (urlPath.includes("?") ? "?" + urlPath.split("?")[1] : "") };
  }
  if (isFile(target + ".html")) return { status: 200, file: target + ".html" };
  return { status: 404 };
}

export function startServer({ root = process.cwd(), port = 0 } = {}) {
  const absoluteRoot = path.resolve(root);
  const server = http.createServer((req, res) => {
    const result = resolveRequest(absoluteRoot, req.url || "/");
    if (result.status === 301) {
      res.writeHead(301, { Location: result.location });
      return res.end();
    }
    if (result.status !== 200) {
      const notFound = path.join(absoluteRoot, "404.html");
      res.writeHead(result.status, { "Content-Type": TYPES[".html"] });
      return res.end(isFile(notFound) ? fs.readFileSync(notFound) : `${result.status}`);
    }
    const type = TYPES[path.extname(result.file).toLowerCase()] || "application/octet-stream";
    const compressible = /^(text\/|application\/(json|xml)|image\/svg)/.test(type);
    const gzip = compressible && /\bgzip\b/.test(req.headers["accept-encoding"] || "");
    const headers = { "Content-Type": type, "Cache-Control": "max-age=600" };
    if (gzip) headers["Content-Encoding"] = "gzip";
    if (compressible) headers["Vary"] = "Accept-Encoding";
    res.writeHead(200, headers);
    if (req.method === "HEAD") return res.end();
    const stream = fs.createReadStream(result.file);
    (gzip ? stream.pipe(zlib.createGzip()) : stream).pipe(res);
  });
  return new Promise(resolve => {
    server.listen(port, "127.0.0.1", () => {
      server.origin = `http://127.0.0.1:${server.address().port}`;
      resolve(server);
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] || 8080);
  const root = process.argv[3] || process.cwd();
  startServer({ root, port }).then(server => console.log(`Serving ${root} at ${server.origin}`));
}

// Serves dist/ exactly the way GitHub Pages does: directory redirects, index.html, 404.html.
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".woff2": "font/woff2", ".woff": "font/woff", ".webmanifest": "application/manifest+json" };
const root = path.resolve("dist"), base = "/everglow/", port = Number(process.env.PORT || 4173);
createServer((req, res) => {
  const u = new URL(req.url, "http://x"), p = decodeURIComponent(u.pathname);
  const miss = () => { res.writeHead(404, { "content-type": TYPES[".html"] }); res.end(readFileSync(path.join(root, "404.html"))); };
  if (!p.startsWith(base)) return miss();
  let f = path.join(root, p.slice(base.length));
  if (!f.startsWith(root) || !existsSync(f)) return miss();
  if (statSync(f).isDirectory()) { if (!p.endsWith("/")) { res.writeHead(301, { location: p + "/" + u.search }); return res.end(); } f = path.join(f, "index.html"); if (!existsSync(f)) return miss(); }
  res.writeHead(200, { "content-type": TYPES[path.extname(f)] ?? "application/octet-stream" }); res.end(readFileSync(f));
}).listen(port, () => console.log(`http://localhost:${port}${base}`));

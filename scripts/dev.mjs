// Local preview server: serves public/ at http://localhost:8080.
// No dependencies. Usage: npm run dev  (or: node scripts/dev.mjs [port])

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("../public", import.meta.url)));
const port = Number(process.argv[2] || process.env.PORT || 8080);

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

async function resolveFile(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  const target = normalize(join(root, decoded));
  if (target !== root && !target.startsWith(root + sep)) return null; // path traversal
  try {
    const s = await stat(target);
    if (s.isDirectory()) return resolveFile(join(decoded, "index.html"));
    return target;
  } catch {
    return null;
  }
}

// This server does not read public/_redirects. Personal demo links
// (/demo/atlas) and the retired /demo-access gate are the two rules it applies.
const DEMO_WORD = /^\/demo\/([A-Za-z0-9]{2,40})\/?$/;

const server = createServer(async (req, res) => {
  const raw = req.url || "/";
  const urlPath = decodeURIComponent(raw.split("?")[0]);
  const query = raw.includes("?") ? raw.slice(raw.indexOf("?")) : "";

  if (urlPath === "/demo-access" || urlPath === "/demo-access/") {
    res.writeHead(302, { Location: "/demo/" + query });
    return res.end();
  }

  let file = await resolveFile(raw);
  // A missing /demo/<word> is the demo itself. Real files such as
  // /demo/index.html still win, so the rewrite cannot loop.
  if (!file && DEMO_WORD.test(urlPath)) file = await resolveFile("/demo/");
  if (!file) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    return res.end("Not found");
  }
  res.writeHead(200, { "Content-Type": types[extname(file)] || "application/octet-stream" });
  res.end(await readFile(file));
});

server.listen(port, () => {
  console.log(`Delta-V site running at http://localhost:${port}`);
});

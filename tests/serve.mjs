import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveInstagramMedia } from "../api/instagram-media.js";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const vercel = JSON.parse(await readFile(join(root, "vercel.json"), "utf8"));
const securityHeaders = Object.fromEntries(
  (vercel.headers?.[0]?.headers || []).map((item) => [item.key, item.value]),
);

const TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".xml": "application/xml; charset=utf-8",
};

function safePath(urlPath) {
  const decoded = decodeURIComponent((urlPath || "/").split("?")[0]);
  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  const resolved = normalize(join(root, relative));
  if (resolved !== root && !resolved.startsWith(root + sep)) return "";
  return resolved;
}

export function startServer(port = 0) {
  const server = createServer(async (req, res) => {
    const requestUrl = new URL(req.url || "/", "http://127.0.0.1");
    const headers = { ...securityHeaders };
    if (requestUrl.pathname === "/api/instagram-media") {
      const result = await resolveInstagramMedia(
        requestUrl.searchParams.get("kind"),
        requestUrl.searchParams.get("code"),
      );
      headers["Content-Type"] = "application/json; charset=utf-8";
      headers["Cache-Control"] = "no-store";
      res.writeHead(result.status, headers);
      res.end(JSON.stringify(result.ok ? { ok: true, ...result.media } : { ok: false, error: result.error }));
      return;
    }
    const filePath = safePath(req.url || "/");
    if (!filePath) {
      res.writeHead(400, headers);
      res.end("Bad request");
      return;
    }
    try {
      const info = await stat(filePath);
      const target = info.isDirectory() ? join(filePath, "index.html") : filePath;
      const body = await readFile(target);
      headers["Content-Type"] = TYPES[extname(target)] || "application/octet-stream";
      res.writeHead(200, headers);
      res.end(body);
    } catch {
      headers["Content-Type"] = "text/plain; charset=utf-8";
      res.writeHead(404, headers);
      res.end("Not found");
    }
  });

  return new Promise((resolve, reject) => {
    server.listen(port, "127.0.0.1", () => {
      const address = server.address();
      resolve({ server, port: address.port });
    });
    server.on("error", reject);
  });
}

const isDirect = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isDirect) {
  const port = Number(process.env.PORT) || 4174;
  const started = await startServer(port);
  console.log(`AVM static server http://127.0.0.1:${started.port}`);
}

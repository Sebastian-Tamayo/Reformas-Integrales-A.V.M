const KIND_RE = /^(p|reel|tv)$/;
const CODE_RE = /^[A-Za-z0-9_-]{5,40}$/;
const MEDIA_HOST_RE = /(^|\.)(cdninstagram\.com|fbcdn\.net)$/i;
const FETCH_MS = 7000;

function safeKind(value) {
  const kind = String(value || "").trim();
  return KIND_RE.test(kind) ? kind : "";
}

function safeCode(value) {
  const code = String(value || "").trim();
  return CODE_RE.test(code) ? code : "";
}

function safeMediaUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return "";
    if (!MEDIA_HOST_RE.test(url.hostname)) return "";
    return url.toString();
  } catch {
    return "";
  }
}

function parseJsonStringLiteral(source, startQuote) {
  if (source[startQuote] !== '"') return null;
  let escaped = '"';
  for (let i = startQuote + 1; i < source.length; i += 1) {
    const ch = source[i];
    escaped += ch;
    if (ch === "\\") {
      escaped += source[i + 1] || "";
      i += 1;
      continue;
    }
    if (ch === '"') {
      try {
        return JSON.parse(escaped);
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function parseInstagramEmbedHtml(html) {
  if (typeof html !== "string" || !html) return null;
  const marker = '"contextJSON":';
  const markerAt = html.indexOf(marker);
  if (markerAt < 0) return null;
  const decoded = parseJsonStringLiteral(html, markerAt + marker.length);
  if (!decoded) return null;

  let data;
  try {
    data = typeof decoded === "string" ? JSON.parse(decoded) : decoded;
  } catch {
    return null;
  }

  const media = data && data.gql_data && data.gql_data.shortcode_media;
  if (!media || typeof media !== "object") return null;

  return {
    isVideo: Boolean(media.is_video && media.video_url),
    videoUrl: safeMediaUrl(media.video_url),
    posterUrl: safeMediaUrl(media.display_url || media.thumbnail_src),
  };
}

export async function resolveInstagramMedia(kindValue, codeValue) {
  const kind = safeKind(kindValue);
  const code = safeCode(codeValue);
  if (!kind || !code) {
    return { ok: false, status: 400, error: "invalid" };
  }

  const embedUrl = `https://www.instagram.com/${kind}/${code}/embed/captioned/`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_MS);

  try {
    const response = await fetch(embedUrl, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        Accept: "text/html",
        "User-Agent": "Mozilla/5.0",
      },
    });
    if (!response.ok) {
      return { ok: false, status: 502, error: "upstream" };
    }
    const html = await response.text();
    const media = parseInstagramEmbedHtml(html);
    if (!media || (!media.videoUrl && !media.posterUrl)) {
      return { ok: false, status: 502, error: "unparsed" };
    }
    return { ok: true, status: 200, media };
  } catch {
    return { ok: false, status: 504, error: "timeout" };
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  const host = req.headers && req.headers.host ? req.headers.host : "localhost";
  const url = new URL(req.url || "/", `https://${host}`);
  const result = await resolveInstagramMedia(url.searchParams.get("kind"), url.searchParams.get("code"));
  res.statusCode = result.status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (!result.ok) {
    res.end(JSON.stringify({ ok: false, error: result.error }));
    return;
  }
  res.end(JSON.stringify({ ok: true, ...result.media }));
}

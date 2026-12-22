export const CONFIG_FETCH_TIMEOUT_MS = 7500;
export const DOSSIER_SEND_WINDOW_MS = 120000;
export const DOSSIER_SEND_KEY = "riavm-last-dossier-send";

const EMAIL_RE = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function sanitizePlainText(value, maxLen = 800) {
  const limit = Number.isFinite(maxLen) && maxLen > 0 ? Math.floor(maxLen) : 800;
  return String(value ?? "")
    .replace(CONTROL_RE, "")
    .slice(0, limit);
}

export function digitsOnly(value) {
  return String(value || "").replace(/\D/g, "");
}

export function safeTelHref(e164) {
  const digits = digitsOnly(e164);
  if (digits.length < 8 || digits.length > 15) return "";
  return `tel:+${digits}`;
}

export function safeWhatsAppHref(e164, text) {
  const digits = digitsOnly(e164);
  if (digits.length < 8 || digits.length > 15) return "";
  const base = `https://wa.me/${digits}`;
  return text ? `${base}?text=${encodeURIComponent(String(text))}` : base;
}

export function safeMailto(email) {
  const value = String(email || "").trim();
  if (!EMAIL_RE.test(value)) return "";
  return `mailto:${value}`;
}

export function safeHttpsUrl(value, hosts) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:") return "";
    if (hosts instanceof Set && !hosts.has(url.hostname)) return "";
    return url.toString();
  } catch {
    return "";
  }
}

export function readStorageJson(storage, key, fallback) {
  try {
    const raw = storage.getItem(key);
    if (raw == null || raw === "") return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function writeStorageJson(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function dossierSendDecision({
  consent = false,
  honeypot = "",
  fingerprint = "",
  lastSend = null,
  now = Date.now(),
  windowMs = DOSSIER_SEND_WINDOW_MS,
} = {}) {
  if (String(honeypot || "").trim()) {
    return { ok: false, reason: "honeypot" };
  }
  if (!consent) {
    return { ok: false, reason: "consent" };
  }
  if (
    lastSend &&
    lastSend.fingerprint === fingerprint &&
    Number.isFinite(Number(lastSend.at)) &&
    now - Number(lastSend.at) < windowMs
  ) {
    return { ok: false, reason: "debounce" };
  }
  return { ok: true, reason: "" };
}

export function removeStorageKey(storage, key) {
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export async function fetchJsonWithTimeout(url, options = {}) {
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : CONFIG_FETCH_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`No se pudo leer ${url} (${response.status})`);
    }
    const data = await response.json();
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error("La configuración del sitio no es válida.");
    }
    return data;
  } catch (error) {
    if (error && error.name === "AbortError") {
      throw new Error("Tiempo de espera agotado al cargar la configuración.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

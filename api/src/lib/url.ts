import crypto from "node:crypto";

export const RESERVED_CODES = new Set([
  "api",
  "health",
  "login",
  "register",
  "dashboard",
  "u",
  "unlock",
  "admin",
  "settings",
  "static",
  "favicon.ico",
  "robots.txt",
]);

export function validateTargetUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, error: "Invalid URL format" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Only http:// and https:// URLs are allowed" };
  }
  return { ok: true, url: parsed.toString() };
}

export function normalizeReferrer(raw?: string | string[]): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return "direct";
  try {
    const parsed = new URL(value);
    return parsed.hostname.replace(/^www\./, "").slice(0, 255);
  } catch {
    return value.slice(0, 255) || "direct";
  }
}

export function hashIp(ip: string, salt: string): string {
  return crypto.createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

export function isBotUserAgent(ua: string): boolean {
  return /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|whatsapp|telegrambot|curl|k6/i.test(ua);
}

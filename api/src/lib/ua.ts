export interface ParsedAgent {
  device: "mobile" | "tablet" | "desktop" | "bot" | "unknown";
  browser: string;
  os: string;
  isBot: boolean;
}

export function parseUserAgent(raw?: string | string[]): ParsedAgent {
  const ua = (Array.isArray(raw) ? raw[0] : raw) ?? "";
  if (!ua) {
    return { device: "unknown", browser: "unknown", os: "unknown", isBot: false };
  }

  const isBot = /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|whatsapp|telegrambot|curl|k6/i.test(ua);

  let device: ParsedAgent["device"] = "desktop";
  if (isBot) device = "bot";
  else if (/ipad|tablet|playbook|silk/i.test(ua)) device = "tablet";
  else if (/mobile|iphone|ipod|android.*mobile|windows phone/i.test(ua)) device = "mobile";

  let browser = "Other";
  if (/edg\//i.test(ua)) browser = "Edge";
  else if (/opr\//i.test(ua) || /opera/i.test(ua)) browser = "Opera";
  else if (/chrome\//i.test(ua) && !/chromium/i.test(ua)) browser = "Chrome";
  else if (/firefox\//i.test(ua)) browser = "Firefox";
  else if (/safari\//i.test(ua) && !/chrome\//i.test(ua)) browser = "Safari";
  else if (/k6/i.test(ua)) browser = "k6";
  else if (/curl/i.test(ua)) browser = "curl";

  let os = "Other";
  if (/windows/i.test(ua)) os = "Windows";
  else if (/android/i.test(ua)) os = "Android";
  else if (/iphone|ipad|ipod/i.test(ua)) os = "iOS";
  else if (/mac os x/i.test(ua)) os = "macOS";
  else if (/linux/i.test(ua)) os = "Linux";

  return { device, browser, os, isBot };
}

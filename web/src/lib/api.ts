const RAW_API_URL = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");

function isLocalhostUrl(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return hostname === "localhost" || hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

/**
 * Returns the backend API base URL.
 * - In cloud production (Vercel), uses NEXT_PUBLIC_API_URL directly.
 * - When testing locally from a phone/tablet on the same Wi-Fi (e.g. http://192.168.1.5:3000),
 *   if NEXT_PUBLIC_API_URL is unset or points to localhost, automatically targets the same host on port 4000.
 */
export function getApiBase(): string {
  if (typeof window !== "undefined") {
    const browserHost = window.location.hostname;
    const isBrowserLocal = browserHost === "localhost" || browserHost === "127.0.0.1";
    if (!RAW_API_URL || (!isBrowserLocal && isLocalhostUrl(RAW_API_URL))) {
      const protocol = window.location.protocol === "https:" ? "https:" : "http:";
      return `${protocol}//${browserHost}:4000`;
    }
  }
  return RAW_API_URL ?? "http://localhost:4000";
}

export const API_BASE = RAW_API_URL ?? "http://localhost:4000";

export const SHORT_BASE =
  process.env.NEXT_PUBLIC_SHORT_BASE_URL?.replace(/\/+$/, "") ?? API_BASE;

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  displayName: string | null;
  bio: string | null;
}

export interface LinkItem {
  id: string;
  shortCode: string;
  shortUrl: string;
  targetUrl: string;
  title: string | null;
  customAlias: boolean;
  showInBio: boolean;
  isActive: boolean;
  hasPassword: boolean;
  expiresAt: string | null;
  maxClicks: number | null;
  clickCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AnalyticsResponse {
  link: LinkItem;
  rangeDays: number;
  summary: {
    totalClicks: number;
    periodClicks: number;
    uniqueVisitors: number;
    botClicks: number;
  };
  timeseries: { date: string; clicks: number }[];
  devices: { name: string; value: number }[];
  browsers: { name: string; value: number }[];
  referrers: { name: string; value: number }[];
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("linkpulse_token");
}

export function setToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) localStorage.setItem("linkpulse_token", token);
  else localStorage.removeItem("linkpulse_token");
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${getApiBase()}${path}`, {
    ...init,
    headers,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get("content-type") ?? "";
  const data = contentType.includes("application/json")
    ? await res.json()
    : await res.text();

  if (!res.ok) {
    const message =
      typeof data === "object" && data && "error" in data
        ? typeof data.error === "string"
          ? data.error
          : JSON.stringify(data.error)
        : `Request failed (${res.status})`;
    throw new Error(message);
  }

  return data as T;
}

import { env } from "../env.js";
import { CACHE_PREFIX, NOT_FOUND_SENTINEL, redis } from "./redis.js";

export interface CachedLink {
  id: string;
  targetUrl: string;
  isActive: boolean;
  hasPassword: boolean;
  expiresAt: string | null;
  maxClicks: number | null;
}

export async function getCachedLink(shortCode: string): Promise<CachedLink | "MISS" | "NOT_FOUND"> {
  if (env.DISABLE_CACHE) return "MISS";
  try {
    const raw = await redis.get(`${CACHE_PREFIX}${shortCode}`);
    if (!raw) return "MISS";
    if (raw === NOT_FOUND_SENTINEL) return "NOT_FOUND";
    return JSON.parse(raw) as CachedLink;
  } catch {
    return "MISS";
  }
}

export async function setCachedLink(shortCode: string, data: CachedLink): Promise<void> {
  if (env.DISABLE_CACHE) return;
  try {
    await redis.set(
      `${CACHE_PREFIX}${shortCode}`,
      JSON.stringify(data),
      "EX",
      env.CACHE_TTL_SECONDS
    );
  } catch {
    // Ignore cache write failures so core flow remains available
  }
}

export async function setCachedNotFound(shortCode: string): Promise<void> {
  if (env.DISABLE_CACHE) return;
  try {
    // Short negative-cache TTL mitigates cache penetration attacks
    await redis.set(`${CACHE_PREFIX}${shortCode}`, NOT_FOUND_SENTINEL, "EX", 60);
  } catch {
    // ignore
  }
}

export async function invalidateCachedLink(shortCode: string): Promise<void> {
  try {
    await redis.del(`${CACHE_PREFIX}${shortCode}`);
  } catch {
    // ignore
  }
}

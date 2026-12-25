import { Redis } from "ioredis";
import { env } from "../env.js";

const useTls = env.REDIS_URL.startsWith("rediss://");

export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: 2,
  enableReadyCheck: true,
  lazyConnect: true,
  connectTimeout: 10_000,
  ...(useTls ? { tls: {} } : {}),
  retryStrategy(times) {
    // Exponential backoff capped at 5s so cloud restarts recover cleanly
    return Math.min(times * 250, 5_000);
  },
});

redis.on("error", (err) => {
  console.error("[redis] connection error:", err.message);
});

export const CLICK_STREAM_KEY = "clicks:stream";
export const CLICK_GROUP_NAME = "click-writers";
export const COUNTER_KEY = "linkpulse:code_counter";
export const CACHE_PREFIX = "link:v1:";
export const NOT_FOUND_SENTINEL = "__NOT_FOUND__";

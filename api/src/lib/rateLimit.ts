import crypto from "node:crypto";
import { redis } from "./redis.js";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetSeconds: number;
}

/**
 * Sliding-window rate limiter implemented with Redis Sorted Sets.
 * Fails open if Redis is unavailable so legitimate traffic is never dropped.
 */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const minScore = now - windowMs;
  const redisKey = `rl:${key}`;
  const member = `${now}-${crypto.randomUUID()}`;

  try {
    const pipeline = redis.multi();
    pipeline.zremrangebyscore(redisKey, 0, minScore);
    pipeline.zadd(redisKey, now, member);
    pipeline.zcard(redisKey);
    pipeline.expire(redisKey, windowSeconds);
    const results = await pipeline.exec();

    const count = Number(results?.[2]?.[1] ?? 0);
    if (count > limit) {
      await redis.zrem(redisKey, member);
      return { allowed: false, remaining: 0, resetSeconds: windowSeconds };
    }
    return {
      allowed: true,
      remaining: Math.max(0, limit - count),
      resetSeconds: windowSeconds,
    };
  } catch {
    return { allowed: true, remaining: limit, resetSeconds: windowSeconds };
  }
}

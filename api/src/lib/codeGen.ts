import crypto from "node:crypto";
import { encodeBase62 } from "./base62.js";
import { COUNTER_KEY, redis } from "./redis.js";

const INITIAL_COUNTER_VALUE = 1_000_000;

export async function generateShortCode(): Promise<string> {
  try {
    await redis.set(COUNTER_KEY, String(INITIAL_COUNTER_VALUE), "NX");
    const nextId = await redis.incr(COUNTER_KEY);
    return encodeBase62(nextId);
  } catch {
    // Fail-open fallback if Redis is temporarily unavailable
    const bytes = crypto.randomBytes(5);
    const num = BigInt("0x" + bytes.toString("hex"));
    return encodeBase62(num).slice(0, 7);
  }
}

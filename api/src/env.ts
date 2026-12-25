import "dotenv/config";
import { z } from "zod";

const stripTrailingSlash = (url: string) => url.replace(/\/+$/, "");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  HOST: z.string().default("0.0.0.0"),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  JWT_SECRET: z.string().min(16).default("dev-secret-change-me-in-production-32chars"),
  PUBLIC_BASE_URL: z.string().url().default("http://localhost:4000").transform(stripTrailingSlash),
  WEB_BASE_URL: z.string().url().default("http://localhost:3000").transform(stripTrailingSlash),
  CORS_ORIGINS: z
    .string()
    .optional()
    .transform((v) =>
      v
        ? v
            .split(",")
            .map((origin) => stripTrailingSlash(origin.trim()))
            .filter(Boolean)
        : []
    ),
  CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
  CLICK_WORKER_POLL_MS: z.coerce.number().int().positive().default(1500),
  RATE_LIMIT_MAX_CREATE: z.coerce.number().int().positive().default(20),
  RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
  IP_HASH_SALT: z.string().default("linkpulse-dev-salt"),
  DISABLE_CACHE: z
    .string()
    .optional()
    .transform((v) => v === "true"),
});

export const env = envSchema.parse(process.env);

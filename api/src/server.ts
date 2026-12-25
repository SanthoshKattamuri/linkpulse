import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import Fastify from "fastify";
import { env } from "./env.js";
import { prisma } from "./lib/prisma.js";
import { redis } from "./lib/redis.js";
import { authRoutes } from "./routes/auth.js";
import { linkRoutes } from "./routes/links.js";
import { publicRoutes } from "./routes/public.js";
import { startClickWorker, stopClickWorker } from "./worker/clickWorker.js";

const allowedOrigins = new Set<string>([env.WEB_BASE_URL, ...env.CORS_ORIGINS]);
const isPrivateLanOrigin = (origin: string): boolean => {
  try {
    const { hostname, protocol } = new URL(origin);
    if (protocol !== "http:" && protocol !== "https:") return false;
    if (hostname === "localhost" || hostname === "127.0.0.1") return true;
    return (
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(hostname)
    );
  } catch {
    return false;
  }
};

const app = Fastify({
  logger: env.NODE_ENV !== "test",
  trustProxy: true,
});

await app.register(cors, {
  origin(origin, callback) {
    // Allow non-browser clients (redirects, curl, k6, mobile webviews)
    if (!origin) {
      callback(null, true);
      return;
    }
    const normalized = origin.replace(/\/+$/, "");
    if (allowedOrigins.has(normalized)) {
      callback(null, true);
      return;
    }
    if (env.NODE_ENV !== "production" && isPrivateLanOrigin(normalized)) {
      callback(null, true);
      return;
    }
    callback(null, false);
  },
  credentials: true,
});

await app.register(jwt, {
  secret: env.JWT_SECRET,
});

await app.register(authRoutes);
await app.register(linkRoutes);
await app.register(publicRoutes);

async function bootstrap() {
  await redis.connect().catch((err) => {
    console.warn("[redis] initial connect failed (will retry):", err.message);
  });
  await startClickWorker();
  await app.listen({ port: env.PORT, host: env.HOST });
}

async function shutdown() {
  await stopClickWorker();
  await app.close();
  await prisma.$disconnect();
  redis.disconnect();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

bootstrap().catch((err) => {
  app.log.error(err);
  process.exit(1);
});

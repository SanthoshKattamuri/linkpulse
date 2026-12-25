import bcrypt from "bcryptjs";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { env } from "../env.js";
import { getCachedLink, setCachedLink, setCachedNotFound, type CachedLink } from "../lib/linkCache.js";
import { prisma } from "../lib/prisma.js";
import { redis } from "../lib/redis.js";
import { parseUserAgent } from "../lib/ua.js";
import { hashIp, normalizeReferrer, RESERVED_CODES } from "../lib/url.js";
import { enqueueClickEvent } from "../worker/clickWorker.js";

async function recordClick(
  linkId: string,
  ip: string,
  userAgent: string | string[] | undefined,
  referer: string | string[] | undefined
): Promise<void> {
  const parsed = parseUserAgent(userAgent);
  await enqueueClickEvent({
    linkId,
    clickedAt: new Date().toISOString(),
    device: parsed.device,
    browser: parsed.browser,
    os: parsed.os,
    referrer: normalizeReferrer(referer),
    ipHash: hashIp(ip, env.IP_HASH_SALT),
    isBot: parsed.isBot,
  });
}

export async function publicRoutes(app: FastifyInstance): Promise<void> {
  app.get("/health", async (_request, reply) => {
    let dbOk = false;
    let redisOk = false;
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbOk = true;
    } catch {
      dbOk = false;
    }
    try {
      const pong = await redis.ping();
      redisOk = pong === "PONG";
    } catch {
      redisOk = false;
    }

    const ok = dbOk && redisOk;
    return reply.code(ok ? 200 : 503).send({
      status: ok ? "ok" : "degraded",
      postgres: dbOk ? "up" : "down",
      redis: redisOk ? "up" : "down",
      cacheEnabled: !env.DISABLE_CACHE,
    });
  });

  app.get<{ Params: { username: string } }>("/api/bio/:username", async (request, reply) => {
    const username = request.params.username.toLowerCase();
    const user = await prisma.user.findUnique({
      where: { username },
      select: {
        username: true,
        displayName: true,
        bio: true,
        links: {
          where: {
            isActive: true,
            showInBio: true,
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          },
          orderBy: { createdAt: "desc" },
          select: {
            shortCode: true,
            title: true,
            targetUrl: true,
            clickCount: true,
          },
        },
      },
    });

    if (!user) {
      return reply.code(404).send({ error: "Profile not found" });
    }

    return {
      profile: {
        username: user.username,
        displayName: user.displayName || user.username,
        bio: user.bio,
        links: user.links.map((l) => ({
          shortCode: l.shortCode,
          shortUrl: `${env.PUBLIC_BASE_URL}/${l.shortCode}`,
          title: l.title || l.targetUrl,
          targetUrl: l.targetUrl,
          clickCount: Number(l.clickCount),
        })),
      },
    };
  });

  app.post<{ Params: { code: string } }>("/:code/unlock", async (request, reply) => {
    const schema = z.object({ password: z.string().min(1) });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Password is required" });
    }

    const link = await prisma.link.findUnique({ where: { shortCode: request.params.code } });
    if (!link || !link.isActive) {
      return reply.code(404).send({ error: "Link not found or inactive" });
    }
    if (link.expiresAt && link.expiresAt < new Date()) {
      return reply.code(410).send({ error: "This link has expired" });
    }
    if (link.maxClicks && Number(link.clickCount) >= link.maxClicks) {
      return reply.code(410).send({ error: "This link has reached its click limit" });
    }

    if (link.passwordHash) {
      const ok = await bcrypt.compare(parsed.data.password, link.passwordHash);
      if (!ok) {
        return reply.code(401).send({ error: "Incorrect password" });
      }
    }

    void recordClick(
      link.id.toString(),
      request.ip,
      request.headers["user-agent"],
      request.headers.referer
    );

    return { targetUrl: link.targetUrl };
  });

  app.get<{ Params: { code: string } }>("/:code", async (request, reply) => {
    const { code } = request.params;
    if (RESERVED_CODES.has(code.toLowerCase())) {
      return reply.code(404).send({ error: "Not found" });
    }

    const cached = await getCachedLink(code);
    if (cached === "NOT_FOUND") {
      return reply.code(404).send({ error: "Short link not found" });
    }

    let linkData: CachedLink;
    if (cached === "MISS") {
      const dbLink = await prisma.link.findUnique({ where: { shortCode: code } });
      if (!dbLink) {
        await setCachedNotFound(code);
        return reply.code(404).send({ error: "Short link not found" });
      }
      linkData = {
        id: dbLink.id.toString(),
        targetUrl: dbLink.targetUrl,
        isActive: dbLink.isActive,
        hasPassword: Boolean(dbLink.passwordHash),
        expiresAt: dbLink.expiresAt?.toISOString() ?? null,
        maxClicks: dbLink.maxClicks,
      };
      await setCachedLink(code, linkData);
    } else {
      linkData = cached;
    }

    if (!linkData.isActive) {
      return reply.code(410).send({ error: "This link has been disabled" });
    }
    if (linkData.expiresAt && new Date(linkData.expiresAt) < new Date()) {
      return reply.code(410).send({ error: "This link has expired" });
    }
    if (linkData.hasPassword) {
      return reply.redirect(`${env.WEB_BASE_URL}/unlock/${code}`, 302);
    }

    // Fire-and-forget click analytics so redirect latency stays minimal
    void recordClick(
      linkData.id,
      request.ip,
      request.headers["user-agent"],
      request.headers.referer
    );

    return reply
      .header("Cache-Control", "no-store")
      .header("X-Cache", cached === "MISS" ? "MISS" : "HIT")
      .redirect(linkData.targetUrl, 302);
  });
}

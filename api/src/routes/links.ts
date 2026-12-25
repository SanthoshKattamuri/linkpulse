import bcrypt from "bcryptjs";
import type { FastifyInstance } from "fastify";
import QRCode from "qrcode";
import { z } from "zod";
import { env } from "../env.js";
import { generateShortCode } from "../lib/codeGen.js";
import { invalidateCachedLink, setCachedLink } from "../lib/linkCache.js";
import { prisma } from "../lib/prisma.js";
import { checkRateLimit } from "../lib/rateLimit.js";
import { RESERVED_CODES, validateTargetUrl } from "../lib/url.js";

const createLinkSchema = z.object({
  targetUrl: z.string().min(1).max(2048),
  title: z.string().max(120).optional(),
  customAlias: z
    .string()
    .min(3)
    .max(24)
    .regex(/^[a-zA-Z0-9_-]+$/, "Alias may only contain letters, numbers, _ and -")
    .optional(),
  password: z.string().min(4).max(100).optional(),
  expiresAt: z.string().datetime().optional().nullable(),
  maxClicks: z.number().int().positive().max(10_000_000).optional().nullable(),
  showInBio: z.boolean().optional(),
});

const updateLinkSchema = z.object({
  targetUrl: z.string().min(1).max(2048).optional(),
  title: z.string().max(120).optional().nullable(),
  isActive: z.boolean().optional(),
  showInBio: z.boolean().optional(),
  expiresAt: z.string().datetime().optional().nullable(),
  maxClicks: z.number().int().positive().max(10_000_000).optional().nullable(),
});

function parseBigIntId(raw: string): bigint | null {
  if (!/^\d+$/.test(raw)) return null;
  return BigInt(raw);
}

function serializeLink(link: {
  id: bigint;
  shortCode: string;
  targetUrl: string;
  title: string | null;
  customAlias: boolean;
  showInBio: boolean;
  isActive: boolean;
  passwordHash: string | null;
  expiresAt: Date | null;
  maxClicks: number | null;
  clickCount: bigint;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: link.id.toString(),
    shortCode: link.shortCode,
    shortUrl: `${env.PUBLIC_BASE_URL}/${link.shortCode}`,
    targetUrl: link.targetUrl,
    title: link.title,
    customAlias: link.customAlias,
    showInBio: link.showInBio,
    isActive: link.isActive,
    hasPassword: Boolean(link.passwordHash),
    expiresAt: link.expiresAt?.toISOString() ?? null,
    maxClicks: link.maxClicks,
    clickCount: Number(link.clickCount),
    createdAt: link.createdAt.toISOString(),
    updatedAt: link.updatedAt.toISOString(),
  };
}

export async function linkRoutes(app: FastifyInstance): Promise<void> {
  app.addHook("preHandler", async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.code(401).send({ error: "Unauthorized" });
    }
  });

  app.get("/api/links", async (request) => {
    const userId = BigInt((request.user as { sub: string }).sub);
    const links = await prisma.link.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
    return { links: links.map(serializeLink) };
  });

  app.post("/api/links", async (request, reply) => {
    const userId = BigInt((request.user as { sub: string }).sub);

    const rl = await checkRateLimit(
      `create:${request.ip}:${userId.toString()}`,
      env.RATE_LIMIT_MAX_CREATE,
      env.RATE_LIMIT_WINDOW_SECONDS
    );
    reply.header("X-RateLimit-Remaining", String(rl.remaining));
    if (!rl.allowed) {
      return reply.code(429).send({ error: "Rate limit exceeded. Try again shortly." });
    }

    const parsed = createLinkSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten().fieldErrors });
    }

    const checkedUrl = validateTargetUrl(parsed.data.targetUrl);
    if (!checkedUrl.ok) {
      return reply.code(400).send({ error: checkedUrl.error });
    }

    let shortCode = parsed.data.customAlias?.trim();
    const isCustom = Boolean(shortCode);

    if (shortCode) {
      if (RESERVED_CODES.has(shortCode.toLowerCase())) {
        return reply.code(400).send({ error: "That alias is reserved" });
      }
      const exists = await prisma.link.findUnique({ where: { shortCode }, select: { id: true } });
      if (exists) {
        return reply.code(409).send({ error: "That custom alias is already taken" });
      }
    } else {
      shortCode = await generateShortCode();
      // Guard against rare collision
      for (let i = 0; i < 3; i++) {
        const exists = await prisma.link.findUnique({ where: { shortCode }, select: { id: true } });
        if (!exists && !RESERVED_CODES.has(shortCode.toLowerCase())) break;
        shortCode = await generateShortCode();
      }
    }

    const passwordHash = parsed.data.password
      ? await bcrypt.hash(parsed.data.password, 10)
      : null;

    const link = await prisma.link.create({
      data: {
        userId,
        shortCode,
        targetUrl: checkedUrl.url,
        title: parsed.data.title?.trim() || null,
        customAlias: isCustom,
        showInBio: parsed.data.showInBio ?? true,
        passwordHash,
        expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null,
        maxClicks: parsed.data.maxClicks ?? null,
      },
    });

    await setCachedLink(link.shortCode, {
      id: link.id.toString(),
      targetUrl: link.targetUrl,
      isActive: link.isActive,
      hasPassword: Boolean(link.passwordHash),
      expiresAt: link.expiresAt?.toISOString() ?? null,
      maxClicks: link.maxClicks,
    });

    return reply.code(201).send({ link: serializeLink(link) });
  });

  app.patch<{ Params: { id: string } }>("/api/links/:id", async (request, reply) => {
    const userId = BigInt((request.user as { sub: string }).sub);
    const linkId = parseBigIntId(request.params.id);
    if (!linkId) {
      return reply.code(400).send({ error: "Invalid link ID" });
    }

    const existing = await prisma.link.findFirst({ where: { id: linkId, userId } });
    if (!existing) {
      return reply.code(404).send({ error: "Link not found" });
    }

    const parsed = updateLinkSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten().fieldErrors });
    }

    let nextTargetUrl = existing.targetUrl;
    if (parsed.data.targetUrl !== undefined) {
      const checked = validateTargetUrl(parsed.data.targetUrl);
      if (!checked.ok) {
        return reply.code(400).send({ error: checked.error });
      }
      nextTargetUrl = checked.url;
    }

    const updated = await prisma.link.update({
      where: { id: linkId },
      data: {
        targetUrl: nextTargetUrl,
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        ...(parsed.data.showInBio !== undefined ? { showInBio: parsed.data.showInBio } : {}),
        ...(parsed.data.expiresAt !== undefined
          ? { expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null }
          : {}),
        ...(parsed.data.maxClicks !== undefined ? { maxClicks: parsed.data.maxClicks } : {}),
      },
    });

    await invalidateCachedLink(updated.shortCode);
    await setCachedLink(updated.shortCode, {
      id: updated.id.toString(),
      targetUrl: updated.targetUrl,
      isActive: updated.isActive,
      hasPassword: Boolean(updated.passwordHash),
      expiresAt: updated.expiresAt?.toISOString() ?? null,
      maxClicks: updated.maxClicks,
    });

    return { link: serializeLink(updated) };
  });

  app.delete<{ Params: { id: string } }>("/api/links/:id", async (request, reply) => {
    const userId = BigInt((request.user as { sub: string }).sub);
    const linkId = parseBigIntId(request.params.id);
    if (!linkId) {
      return reply.code(400).send({ error: "Invalid link ID" });
    }

    const existing = await prisma.link.findFirst({ where: { id: linkId, userId } });
    if (!existing) {
      return reply.code(404).send({ error: "Link not found" });
    }

    await prisma.link.delete({ where: { id: linkId } });
    await invalidateCachedLink(existing.shortCode);
    return reply.code(204).send();
  });

  app.get<{ Params: { id: string } }>("/api/links/:id/qr", async (request, reply) => {
    const userId = BigInt((request.user as { sub: string }).sub);
    const linkId = parseBigIntId(request.params.id);
    if (!linkId) {
      return reply.code(400).send({ error: "Invalid link ID" });
    }

    const link = await prisma.link.findFirst({ where: { id: linkId, userId } });
    if (!link) {
      return reply.code(404).send({ error: "Link not found" });
    }

    const shortUrl = `${env.PUBLIC_BASE_URL}/${link.shortCode}`;
    const svg = await QRCode.toString(shortUrl, { type: "svg", margin: 2, width: 280 });
    return reply.header("Content-Type", "image/svg+xml").send(svg);
  });

  app.get<{ Params: { id: string }; Querystring: { days?: string } }>(
    "/api/links/:id/analytics",
    async (request, reply) => {
      const userId = BigInt((request.user as { sub: string }).sub);
      const linkId = parseBigIntId(request.params.id);
      if (!linkId) {
        return reply.code(400).send({ error: "Invalid link ID" });
      }
      const days = Math.min(90, Math.max(1, Number(request.query.days ?? 14)));

      const link = await prisma.link.findFirst({ where: { id: linkId, userId } });
      if (!link) {
        return reply.code(404).send({ error: "Link not found" });
      }

      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      const events = await prisma.clickEvent.findMany({
        where: { linkId, clickedAt: { gte: since } },
        orderBy: { clickedAt: "asc" },
      });

      const byDay = new Map<string, number>();
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
        byDay.set(d.toISOString().slice(0, 10), 0);
      }

      const devices = new Map<string, number>();
      const browsers = new Map<string, number>();
      const referrers = new Map<string, number>();
      const uniqueIps = new Set<string>();
      let botClicks = 0;

      for (const ev of events) {
        const day = ev.clickedAt.toISOString().slice(0, 10);
        if (byDay.has(day)) byDay.set(day, (byDay.get(day) ?? 0) + 1);
        devices.set(ev.device, (devices.get(ev.device) ?? 0) + 1);
        browsers.set(ev.browser, (browsers.get(ev.browser) ?? 0) + 1);
        referrers.set(ev.referrer, (referrers.get(ev.referrer) ?? 0) + 1);
        uniqueIps.add(ev.ipHash);
        if (ev.isBot) botClicks++;
      }

      const toSortedList = (map: Map<string, number>) =>
        Array.from(map.entries())
          .map(([name, value]) => ({ name, value }))
          .sort((a, b) => b.value - a.value)
          .slice(0, 8);

      return {
        link: serializeLink(link),
        rangeDays: days,
        summary: {
          totalClicks: Number(link.clickCount),
          periodClicks: events.length,
          uniqueVisitors: uniqueIps.size,
          botClicks,
        },
        timeseries: Array.from(byDay.entries()).map(([date, clicks]) => ({ date, clicks })),
        devices: toSortedList(devices),
        browsers: toSortedList(browsers),
        referrers: toSortedList(referrers),
      };
    }
  );
}

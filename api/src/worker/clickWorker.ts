import { env } from "../env.js";
import { prisma } from "../lib/prisma.js";
import { CLICK_GROUP_NAME, CLICK_STREAM_KEY, redis } from "../lib/redis.js";

export interface ClickEventPayload {
  linkId: string;
  clickedAt: string;
  device: string;
  browser: string;
  os: string;
  referrer: string;
  ipHash: string;
  isBot: boolean;
}

const CONSUMER_NAME = `worker-${process.pid}`;
const BATCH_SIZE = 100;
const POLL_INTERVAL_MS = env.CLICK_WORKER_POLL_MS;

let timer: NodeJS.Timeout | null = null;
let running = false;

export async function enqueueClickEvent(payload: ClickEventPayload): Promise<void> {
  try {
    await redis.xadd(
      CLICK_STREAM_KEY,
      "MAXLEN",
      "~",
      "100000",
      "*",
      "linkId",
      payload.linkId,
      "clickedAt",
      payload.clickedAt,
      "device",
      payload.device,
      "browser",
      payload.browser,
      "os",
      payload.os,
      "referrer",
      payload.referrer,
      "ipHash",
      payload.ipHash,
      "isBot",
      payload.isBot ? "1" : "0"
    );
  } catch {
    // Non-blocking: never fail redirects if analytics enqueue fails
  }
}

async function ensureConsumerGroup(): Promise<void> {
  try {
    await redis.xgroup("CREATE", CLICK_STREAM_KEY, CLICK_GROUP_NAME, "0", "MKSTREAM");
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (!message.includes("BUSYGROUP")) {
      throw err;
    }
  }
}

function fieldsToObject(fields: string[]): Record<string, string> {
  const obj: Record<string, string> = {};
  for (let i = 0; i < fields.length; i += 2) {
    obj[fields[i]] = fields[i + 1];
  }
  return obj;
}

async function flushOnce(): Promise<void> {
  if (running || redis.status !== "ready") return;
  running = true;
  try {
    const response = (await redis.xreadgroup(
      "GROUP",
      CLICK_GROUP_NAME,
      CONSUMER_NAME,
      "COUNT",
      BATCH_SIZE,
      "STREAMS",
      CLICK_STREAM_KEY,
      ">"
    )) as [string, [string, string[]][]][] | null;

    if (!response || response.length === 0) return;
    const entries = response[0][1];
    if (entries.length === 0) return;

    const messageIds: string[] = [];
    const rows: {
      linkId: bigint;
      clickedAt: Date;
      device: string;
      browser: string;
      os: string;
      referrer: string;
      ipHash: string;
      isBot: boolean;
    }[] = [];
    const incrementByLink = new Map<string, number>();

    for (const [id, fields] of entries) {
      messageIds.push(id);
      const data = fieldsToObject(fields);
      if (!data.linkId) continue;

      rows.push({
        linkId: BigInt(data.linkId),
        clickedAt: data.clickedAt ? new Date(data.clickedAt) : new Date(),
        device: (data.device || "unknown").slice(0, 20),
        browser: (data.browser || "unknown").slice(0, 40),
        os: (data.os || "unknown").slice(0, 40),
        referrer: (data.referrer || "direct").slice(0, 255),
        ipHash: (data.ipHash || "0".repeat(64)).slice(0, 64),
        isBot: data.isBot === "1",
      });

      incrementByLink.set(data.linkId, (incrementByLink.get(data.linkId) ?? 0) + 1);
    }

    if (rows.length > 0) {
      // Filter out orphaned events for links that were deleted while still queued
      // in Redis Streams, preventing poison-pill P2003 loops from blocking the stream.
      const candidateLinkIds = Array.from(incrementByLink.keys()).map((id) => BigInt(id));
      const existingLinks = await prisma.link.findMany({
        where: { id: { in: candidateLinkIds } },
        select: { id: true },
      });
      const existingIdSet = new Set(existingLinks.map((l) => l.id.toString()));

      const validRows = rows.filter((row) => existingIdSet.has(row.linkId.toString()));
      const validIncrements = Array.from(incrementByLink.entries()).filter(([linkId]) =>
        existingIdSet.has(linkId)
      );

      const droppedCount = rows.length - validRows.length;
      if (droppedCount > 0) {
        console.warn(`[clickWorker] dropped ${droppedCount} orphaned click event(s) for deleted link(s)`);
      }

      if (validRows.length > 0) {
        await prisma.$transaction([
          prisma.clickEvent.createMany({ data: validRows, skipDuplicates: false }),
          ...validIncrements.map(([linkId, count]) =>
            prisma.link.update({
              where: { id: BigInt(linkId) },
              data: { clickCount: { increment: count } },
            })
          ),
        ]);
      }
    }

    // Acknowledge after committing valid rows (and safely discarding orphaned ones)
    if (messageIds.length > 0) {
      await redis.xack(CLICK_STREAM_KEY, CLICK_GROUP_NAME, ...messageIds);
    }
  } catch (err) {
    console.error("[clickWorker] batch flush failed:", err);
  } finally {
    running = false;
  }
}

export async function startClickWorker(): Promise<void> {
  try {
    await ensureConsumerGroup();
  } catch (err) {
    console.error("[clickWorker] could not initialize stream group:", err);
  }
  timer = setInterval(() => {
    void flushOnce();
  }, POLL_INTERVAL_MS);
}

export async function stopClickWorker(): Promise<void> {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  await flushOnce();
}

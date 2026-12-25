import bcrypt from "bcryptjs";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";

const registerSchema = z.object({
  email: z.string().email().max(120),
  username: z
    .string()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_-]+$/, "Username can only contain letters, numbers, _ and -"),
  password: z.string().min(8).max(100),
  displayName: z.string().max(80).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/auth/register", async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten().fieldErrors });
    }

    const email = parsed.data.email.toLowerCase().trim();
    const username = parsed.data.username.toLowerCase().trim();

    const existing = await prisma.user.findFirst({
      where: { OR: [{ email }, { username }] },
      select: { email: true, username: true },
    });
    if (existing) {
      const field = existing.email === email ? "Email" : "Username";
      return reply.code(409).send({ error: `${field} is already taken` });
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const user = await prisma.user.create({
      data: {
        email,
        username,
        passwordHash,
        displayName: parsed.data.displayName?.trim() || username,
      },
      select: { id: true, email: true, username: true, displayName: true, bio: true },
    });

    const token = app.jwt.sign({ sub: user.id.toString(), username: user.username });
    return reply.code(201).send({
      token,
      user: { ...user, id: user.id.toString() },
    });
  });

  app.post("/api/auth/login", async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Valid email and password are required" });
    }

    const email = parsed.data.email.toLowerCase().trim();
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return reply.code(401).send({ error: "Invalid email or password" });
    }

    const match = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!match) {
      return reply.code(401).send({ error: "Invalid email or password" });
    }

    const token = app.jwt.sign({ sub: user.id.toString(), username: user.username });
    return {
      token,
      user: {
        id: user.id.toString(),
        email: user.email,
        username: user.username,
        displayName: user.displayName,
        bio: user.bio,
      },
    };
  });

  app.get("/api/auth/me", async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.code(401).send({ error: "Unauthorized" });
    }

    const payload = request.user as { sub: string };
    const user = await prisma.user.findUnique({
      where: { id: BigInt(payload.sub) },
      select: { id: true, email: true, username: true, displayName: true, bio: true, createdAt: true },
    });
    if (!user) {
      return reply.code(404).send({ error: "User not found" });
    }

    return { user: { ...user, id: user.id.toString() } };
  });

  app.patch("/api/auth/profile", async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.code(401).send({ error: "Unauthorized" });
    }

    const schema = z.object({
      displayName: z.string().max(80).optional(),
      bio: z.string().max(240).optional(),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid profile fields" });
    }

    const payload = request.user as { sub: string };
    const user = await prisma.user.update({
      where: { id: BigInt(payload.sub) },
      data: {
        ...(parsed.data.displayName !== undefined ? { displayName: parsed.data.displayName } : {}),
        ...(parsed.data.bio !== undefined ? { bio: parsed.data.bio } : {}),
      },
      select: { id: true, email: true, username: true, displayName: true, bio: true },
    });

    return { user: { ...user, id: user.id.toString() } };
  });
}

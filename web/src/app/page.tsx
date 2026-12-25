import Link from "next/link";
import { ArrowRight, BarChart3, Link2, QrCode, ShieldCheck, Zap } from "lucide-react";

const FEATURES = [
  {
    icon: Zap,
    title: "Redis-Cached 302 Redirects",
    desc: "Cache-aside lookups with negative caching serve hot links in single-digit milliseconds while preserving accurate click tracking.",
  },
  {
    icon: BarChart3,
    title: "Non-Blocking Click Analytics",
    desc: "Clicks stream to Redis Streams and batch-flush to Postgres via a consumer-group worker — analytics never slow redirects.",
  },
  {
    icon: QrCode,
    title: "QR Codes & Link-in-Bio",
    desc: "Downloadable SVG QR codes plus a public /u/username profile aggregating your active links automatically.",
  },
  {
    icon: ShieldCheck,
    title: "Rate Limiting & Security",
    desc: "Sliding-window Redis rate limits, password-protected links, expiry dates, SHA-256 IP privacy hashing, and URL scheme filtering.",
  },
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-950 to-slate-900">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Link href="/" className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600">
            <Link2 className="h-4 w-4 text-white" />
          </span>
          LinkPulse
        </Link>
        <nav className="flex items-center gap-4 text-sm">
          <Link href="/login" className="text-slate-300 hover:text-white">
            Sign in
          </Link>
          <Link
            href="/register"
            className="rounded-lg bg-brand-600 px-4 py-2 font-medium text-white hover:bg-brand-500"
          >
            Get started
          </Link>
        </nav>
      </header>

      <section className="mx-auto max-w-4xl px-6 pb-20 pt-20 text-center">
        <span className="inline-flex items-center rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
          Built with Fastify · Prisma · PostgreSQL · Redis Streams · Next.js
        </span>
        <h1 className="mt-6 text-4xl font-bold tracking-tight text-white sm:text-6xl">
          Short links engineered for{" "}
          <span className="bg-gradient-to-r from-indigo-400 to-cyan-400 bg-clip-text text-transparent">
            speed & insight
          </span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-400">
          Create custom short URLs, generate QR codes, publish a Link-in-Bio page, and monitor
          real-time device, browser, and referrer analytics without slowing down redirects.
        </p>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
          <Link
            href="/register"
            className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-950/50 hover:bg-brand-500"
          >
            Open Dashboard <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/login"
            className="rounded-lg border border-slate-700 px-6 py-3 text-sm font-semibold text-slate-200 hover:border-slate-500"
          >
            Sign in
          </Link>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-6 px-6 pb-24 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map(({ icon: Icon, title, desc }) => (
          <div
            key={title}
            className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 transition hover:border-slate-700"
          >
            <Icon className="h-6 w-6 text-indigo-400" />
            <h2 className="mt-4 text-base font-semibold text-white">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">{desc}</p>
          </div>
        ))}
      </section>
    </main>
  );
}

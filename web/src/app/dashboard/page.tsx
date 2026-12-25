"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  BarChart3,
  Check,
  Copy,
  ExternalLink,
  Link2,
  Lock,
  LogOut,
  Plus,
  QrCode,
  Trash2,
  User,
  X,
} from "lucide-react";
import { apiFetch, getApiBase, getToken, setToken, type LinkItem, type UserProfile } from "@/lib/api";

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [links, setLinks] = useState<LinkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create form state
  const [targetUrl, setTargetUrl] = useState("");
  const [title, setTitle] = useState("");
  const [customAlias, setCustomAlias] = useState("");
  const [password, setPassword] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [showInBio, setShowInBio] = useState(true);
  const [creating, setCreating] = useState(false);

  // QR modal state
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [qrTitle, setQrTitle] = useState<string>("");

  const loadData = useCallback(async () => {
    try {
      const [meRes, linksRes] = await Promise.all([
        apiFetch<{ user: UserProfile }>("/api/auth/me"),
        apiFetch<{ links: LinkItem[] }>("/api/links"),
      ]);
      setUser(meRes.user);
      setLinks(linksRes.links);
    } catch {
      setToken(null);
      router.push("/login");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    if (!getToken()) {
      router.push("/login");
      return;
    }
    void loadData();
  }, [loadData, router]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const res = await apiFetch<{ link: LinkItem }>("/api/links", {
        method: "POST",
        body: JSON.stringify({
          targetUrl,
          title: title || undefined,
          customAlias: customAlias || undefined,
          password: password || undefined,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : undefined,
          showInBio,
        }),
      });
      setLinks((prev) => [res.link, ...prev]);
      setTargetUrl("");
      setTitle("");
      setCustomAlias("");
      setPassword("");
      setExpiresAt("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create link");
    } finally {
      setCreating(false);
    }
  }

  async function toggleActive(link: LinkItem) {
    const res = await apiFetch<{ link: LinkItem }>(`/api/links/${link.id}`, {
      method: "PATCH",
      body: JSON.stringify({ isActive: !link.isActive }),
    });
    setLinks((prev) => prev.map((item) => (item.id === link.id ? res.link : item)));
  }

  async function deleteLink(link: LinkItem) {
    await apiFetch<void>(`/api/links/${link.id}`, { method: "DELETE" });
    setLinks((prev) => prev.filter((item) => item.id !== link.id));
  }

  async function openQr(link: LinkItem) {
    const token = getToken();
    const res = await fetch(`${getApiBase()}/api/links/${link.id}/qr`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const svg = await res.text();
    setQrSvg(svg);
    setQrTitle(link.shortUrl);
  }

  function copyUrl(link: LinkItem) {
    void navigator.clipboard.writeText(link.shortUrl);
    setCopiedId(link.id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  function handleLogout() {
    setToken(null);
    router.push("/");
  }

  const totalClicks = links.reduce((sum, l) => sum + l.clickCount, 0);
  const activeCount = links.filter((l) => l.isActive).length;

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center text-slate-400">
        Loading dashboard...
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600">
            <Link2 className="h-5 w-5 text-white" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-white">LinkPulse Dashboard</h1>
            <p className="text-xs text-slate-400">Signed in as @{user?.username}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 text-sm">
          {user && (
            <Link
              href={`/u/${user.username}`}
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-slate-200 hover:border-indigo-500"
            >
              <User className="h-4 w-4" /> My Bio Page
            </Link>
          )}
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300 hover:border-rose-500 hover:text-rose-300"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </header>

      <section className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs uppercase tracking-wider text-slate-400">Total Links</p>
          <p className="mt-2 text-3xl font-bold text-white">{links.length}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs uppercase tracking-wider text-slate-400">Active Links</p>
          <p className="mt-2 text-3xl font-bold text-emerald-400">{activeCount}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs uppercase tracking-wider text-slate-400">Total Clicks</p>
          <p className="mt-2 text-3xl font-bold text-indigo-400">{totalClicks}</p>
        </div>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="flex items-center gap-2 text-base font-semibold text-white">
          <Plus className="h-4 w-4 text-indigo-400" /> Shorten a new URL
        </h2>
        <form onSubmit={handleCreate} className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <label className="mb-1 block text-xs text-slate-400">Destination URL *</label>
            <input
              type="url"
              required
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://github.com/yourname/project"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Custom alias (optional)</label>
            <input
              type="text"
              value={customAlias}
              onChange={(e) => setCustomAlias(e.target.value)}
              placeholder="my-resume"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Title (shown on Bio page)</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="GitHub Portfolio"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Password protect (optional)</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 4 chars"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Expires at (optional)</label>
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex items-center justify-between gap-4 md:col-span-2 lg:col-span-3">
            <label className="inline-flex items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={showInBio}
                onChange={(e) => setShowInBio(e.target.checked)}
                className="rounded border-slate-600 bg-slate-950"
              />
              Display on my public Link-in-Bio page
            </label>
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-500 disabled:opacity-60"
            >
              {creating ? "Creating..." : "Create Short Link"}
            </button>
          </div>
        </form>
        {error && (
          <p className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
            {error}
          </p>
        )}
      </section>

      <section className="mt-8 space-y-3">
        <h2 className="text-base font-semibold text-white">Your Links</h2>
        {links.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 p-10 text-center text-sm text-slate-400">
            No links yet. Create your first short URL above!
          </div>
        ) : (
          links.map((link) => (
            <div
              key={link.id}
              className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={link.shortUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-sm font-semibold text-indigo-400 hover:underline"
                  >
                    {link.shortUrl} <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  {link.hasPassword && (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-500/10 px-2 py-0.5 text-xs text-amber-300">
                      <Lock className="h-3 w-3" /> Protected
                    </span>
                  )}
                  {!link.isActive && (
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-400">
                      Paused
                    </span>
                  )}
                </div>
                {link.title && <p className="mt-1 text-sm font-medium text-slate-200">{link.title}</p>}
                <p className="truncate text-xs text-slate-500">{link.targetUrl}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-300">
                  {link.clickCount} clicks
                </span>
                <button
                  onClick={() => copyUrl(link)}
                  title="Copy short URL"
                  className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:border-indigo-500"
                >
                  {copiedId === link.id ? (
                    <Check className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
                <button
                  onClick={() => void openQr(link)}
                  title="Show QR code"
                  className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:border-indigo-500"
                >
                  <QrCode className="h-4 w-4" />
                </button>
                <Link
                  href={`/dashboard/links/${link.id}`}
                  title="View analytics"
                  className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:border-indigo-500"
                >
                  <BarChart3 className="h-4 w-4" />
                </Link>
                <button
                  onClick={() => void toggleActive(link)}
                  className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:border-slate-500"
                >
                  {link.isActive ? "Pause" : "Resume"}
                </button>
                <button
                  onClick={() => void deleteLink(link)}
                  title="Delete link"
                  className="rounded-lg border border-slate-700 p-2 text-slate-400 hover:border-rose-500 hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </section>

      {qrSvg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-xs rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">QR Code</h3>
              <button onClick={() => setQrSvg(null)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div
              className="mx-auto flex justify-center rounded-xl bg-white p-3"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
            <p className="mt-3 truncate font-mono text-xs text-slate-400">{qrTitle}</p>
            <a
              download="linkpulse-qr.svg"
              href={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg)}`}
              className="mt-4 inline-block w-full rounded-lg bg-brand-600 py-2 text-sm font-semibold text-white hover:bg-brand-500"
            >
              Download SVG
            </a>
          </div>
        </div>
      )}
    </main>
  );
}

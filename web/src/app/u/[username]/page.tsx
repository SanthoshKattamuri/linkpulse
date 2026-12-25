import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Link2 } from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") ?? "http://localhost:4000";

interface BioProfile {
  username: string;
  displayName: string;
  bio: string | null;
  links: {
    shortCode: string;
    shortUrl: string;
    title: string;
    targetUrl: string;
    clickCount: number;
  }[];
}

export const dynamic = "force-dynamic";

export default async function BioPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const res = await fetch(`${API_BASE}/api/bio/${encodeURIComponent(username)}`, {
    cache: "no-store",
  });

  if (!res.ok) {
    notFound();
  }

  const { profile } = (await res.json()) as { profile: BioProfile };

  return (
    <main className="min-h-screen bg-gradient-to-b from-indigo-950/40 via-slate-950 to-slate-950 px-4 py-16">
      <div className="mx-auto max-w-md text-center">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-cyan-500 text-2xl font-bold text-white shadow-lg">
          {profile.displayName.slice(0, 2).toUpperCase()}
        </div>
        <h1 className="mt-4 text-2xl font-bold text-white">{profile.displayName}</h1>
        <p className="text-sm text-indigo-300">@{profile.username}</p>
        {profile.bio && <p className="mt-3 text-sm text-slate-400">{profile.bio}</p>}

        <div className="mt-8 space-y-3">
          {profile.links.length === 0 ? (
            <p className="text-sm text-slate-500">No public links added yet.</p>
          ) : (
            profile.links.map((link) => (
              <a
                key={link.shortCode}
                href={link.shortUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/80 px-5 py-4 text-left text-sm font-medium text-white transition hover:border-indigo-500 hover:bg-slate-900"
              >
                <span className="truncate">{link.title}</span>
                <ExternalLink className="h-4 w-4 shrink-0 text-indigo-400" />
              </a>
            ))
          )}
        </div>

        <Link
          href="/"
          className="mt-12 inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-300"
        >
          <Link2 className="h-3.5 w-3.5" /> Powered by LinkPulse
        </Link>
      </div>
    </main>
  );
}

"use client";

import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Lock } from "lucide-react";
import { getApiBase } from "@/lib/api";

export default function UnlockPage() {
  const params = useParams<{ code: string }>();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleUnlock(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`${getApiBase()}/${params.code}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as { targetUrl?: string; error?: string };
      if (!res.ok || !data.targetUrl) {
        throw new Error(data.error ?? "Could not unlock link");
      }
      window.location.href = data.targetUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unlock failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-300">
          <Lock className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-white">Protected Link</h1>
        <p className="mt-1 text-sm text-slate-400">
          Enter the password to continue to <code className="text-indigo-300">/{params.code}</code>.
        </p>

        <form onSubmit={handleUnlock} className="mt-6 space-y-4">
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500"
          />
          {error && <p className="text-sm text-rose-400">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-brand-600 py-2.5 text-sm font-semibold text-white hover:bg-brand-500 disabled:opacity-60"
          >
            {loading ? "Checking..." : "Unlock & Continue"}
          </button>
        </form>
      </div>
    </main>
  );
}

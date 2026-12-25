"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, ExternalLink } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch, getToken, type AnalyticsResponse } from "@/lib/api";

export default function LinkAnalyticsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [days, setDays] = useState(14);
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!getToken()) {
      router.push("/login");
      return;
    }
    apiFetch<AnalyticsResponse>(`/api/links/${params.id}/analytics?days=${days}`)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load analytics"));
  }, [days, params.id, router]);

  if (error) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-12">
        <p className="text-rose-400">{error}</p>
        <Link href="/dashboard" className="mt-4 inline-block text-indigo-400 hover:underline">
          Back to dashboard
        </Link>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="flex min-h-screen items-center justify-center text-slate-400">
        Loading analytics...
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Back to dashboard
          </Link>
          <h1 className="mt-2 flex items-center gap-2 text-2xl font-bold text-white">
            {data.link.title || `/${data.link.shortCode}`}
          </h1>
          <a
            href={data.link.shortUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex items-center gap-1 font-mono text-sm text-indigo-400 hover:underline"
          >
            {data.link.shortUrl} <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <select
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
        >
          <option value={7}>Last 7 days</option>
          <option value={14}>Last 14 days</option>
          <option value={30}>Last 30 days</option>
        </select>
      </div>

      <section className="mt-6 grid gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs uppercase text-slate-400">Total Clicks</p>
          <p className="mt-2 text-2xl font-bold text-white">{data.summary.totalClicks}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs uppercase text-slate-400">Clicks ({days}d)</p>
          <p className="mt-2 text-2xl font-bold text-indigo-400">{data.summary.periodClicks}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs uppercase text-slate-400">Unique Visitors</p>
          <p className="mt-2 text-2xl font-bold text-emerald-400">{data.summary.uniqueVisitors}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs uppercase text-slate-400">Bot / Benchmark Hits</p>
          <p className="mt-2 text-2xl font-bold text-amber-400">{data.summary.botClicks}</p>
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="mb-4 text-sm font-semibold text-white">Clicks Over Time</h2>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.timeseries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
              <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0f172a",
                  border: "1px solid #334155",
                  borderRadius: "8px",
                }}
              />
              <Area
                type="monotone"
                dataKey="clicks"
                stroke="#6366f1"
                fill="#6366f1"
                fillOpacity={0.25}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <h2 className="mb-4 text-sm font-semibold text-white">Devices</h2>
          {data.devices.length === 0 ? (
            <p className="text-sm text-slate-500">No clicks yet.</p>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.devices}>
                  <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155" }}
                  />
                  <Bar dataKey="value" fill="#6366f1" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <h2 className="mb-4 text-sm font-semibold text-white">Top Browsers</h2>
          <ul className="space-y-2.5 text-sm">
            {data.browsers.length === 0 && <li className="text-slate-500">No clicks yet.</li>}
            {data.browsers.map((b) => (
              <li key={b.name} className="flex items-center justify-between text-slate-300">
                <span>{b.name}</span>
                <span className="font-mono text-indigo-400">{b.value}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <h2 className="mb-4 text-sm font-semibold text-white">Top Referrers</h2>
          <ul className="space-y-2.5 text-sm">
            {data.referrers.length === 0 && <li className="text-slate-500">No clicks yet.</li>}
            {data.referrers.map((r) => (
              <li key={r.name} className="flex items-center justify-between text-slate-300">
                <span className="truncate">{r.name}</span>
                <span className="font-mono text-emerald-400">{r.value}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}

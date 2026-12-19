"use client";

import { useCallback, useEffect, useState } from "react";
import type { ApiResponse } from "@/lib/types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const payload = (await response.json()) as ApiResponse<T>;
  if (!response.ok || !payload.ok) throw new Error(payload.ok ? "Request failed." : payload.error);
  return payload.data;
}

export function LocalHealthPanel() {
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void request<Record<string, unknown>>("/api/local/health")
        .then(setHealth)
        .catch((err: unknown) => setError(err instanceof Error ? err.message : "Health check failed."));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
      <h3 className="font-black">Local application health</h3>
      {error ? <p className="mt-2 text-sm font-bold text-red-700">{error}</p> : null}
      {health ? (
        <ul className="mt-3 space-y-1 text-sm font-bold text-stone-600">
          <li>Database: {health.database ? "connected" : "unavailable"}</li>
          <li>FFmpeg: {health.ffmpeg ? "found" : "missing"}</li>
          <li>FFprobe: {health.ffprobe ? "found" : "missing"}</li>
          <li>Queued workflows: {String(health.queuedWorkflows ?? 0)}</li>
          <li>Speech: {String(health.speech ?? "unknown")}</li>
          <li>Voices: {Array.isArray(health.voices) ? health.voices.join(", ") : "none"}</li>
          <li>Hindi voice: {health.hindiSupported ? "installed" : "not installed"}</li>
          <li>LLM: {String(health.llmProvider ?? "mock")}{health.llmProvider === "mock" ? " (mock, not genuine AI)" : ""}</li>
          <li>Quality profile: {String(health.qualityProfile ?? "lightweight_local")}</li>
          <li>Genuine AI short: {health.genuineShortReady ? "ready" : "blocked until a real model is installed"}</li>
          {Array.isArray(health.blockers) && health.blockers.length ? <li>Blockers: {health.blockers.join(" ")}</li> : null}
          {health.ownerDecision ? <li>{String(health.ownerDecision)}</li> : null}
          <li>Publishing: disabled. Export only.</li>
          <li>Paid providers: {String(health.paidProviders)}</li>
        </ul>
      ) : <p className="mt-2 text-sm text-stone-500">Checking local services…</p>}
    </section>
  );
}

export function ChannelDiscoveryPanel({ channelId }: { channelId: string | null }) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [sources, setSources] = useState<Array<{ id: string; title: string; adapter: string }>>([]);

  const load = useCallback(async (id: string) => {
    const data = await request<{ sources: Array<{ id: string; title: string; adapter: string }> }>(`/api/channels/${id}/discovery`);
    setSources(data.sources);
  }, []);

  useEffect(() => {
    if (!channelId) return;
    const timer = window.setTimeout(() => {
      void load(channelId).catch((err: unknown) => setNotice(err instanceof Error ? err.message : "Could not load discovery."));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [channelId, load]);

  async function ingest(adapter: "manual" | "history") {
    if (!channelId) return;
    try {
      await request(`/api/channels/${channelId}/discovery`, {
        method: "POST",
        body: JSON.stringify(adapter === "history"
          ? { action: "ingest", adapter: "history" }
          : {
              action: "ingest",
              adapter: "manual",
              items: [{ title, text, fetchedAt: new Date().toISOString(), rights: "allowed" }],
            }),
      });
      await load(channelId);
      setNotice(adapter === "history" ? "Channel history imported." : "Manual source saved.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Discovery failed.");
    }
  }

  return (
    <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
      <h3 className="font-black">Content discovery</h3>
      <p className="mt-1 text-xs font-bold text-stone-500">Manual notes and channel history. Fixture text is labeled by adapter and is not a live trend.</p>
      <div className="mt-3 grid gap-2">
        <input className="rounded-lg border border-stone-200 px-3 py-2 text-sm" placeholder="Topic title" value={title} onChange={(event) => setTitle(event.target.value)} />
        <textarea className="rounded-lg border border-stone-200 px-3 py-2 text-sm" placeholder="Imported or observed note" value={text} onChange={(event) => setText(event.target.value)} />
        <div className="flex gap-2">
          <button className="rounded-lg bg-stone-950 px-3 py-2 text-xs font-black text-white" onClick={() => void ingest("manual")}>Save manual source</button>
          <button className="rounded-lg border border-stone-200 px-3 py-2 text-xs font-black" onClick={() => void ingest("history")}>Import channel history</button>
        </div>
      </div>
      {notice ? <p className="mt-2 text-xs font-bold text-stone-600">{notice}</p> : null}
      <ul className="mt-3 space-y-1 text-sm">
        {sources.slice(0, 8).map((source) => <li key={source.id}>{source.title} · {source.adapter}</li>)}
      </ul>
    </section>
  );
}

export function CreativeDirectorPanel({ channelId }: { channelId: string | null }) {
  const [prompt, setPrompt] = useState("Make a 45-second Short on why airline seats got narrower, curious tone.");
  const [plan, setPlan] = useState<Record<string, unknown> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function generate() {
    if (!channelId) return;
    try {
      const data = await request<{ plan: Record<string, unknown>; mockLlmBanner: string | null }>(`/api/channels/${channelId}/director`, {
        method: "POST",
        body: JSON.stringify({ prompt, mode: "approval" }),
      });
      setPlan(data.plan);
      setNotice(data.mockLlmBanner || "Plan uses available local providers only. Export stops before publish.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Creative Director failed.");
    }
  }

  return (
    <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
      <h3 className="font-black">Creative Director</h3>
      <p className="mt-1 text-xs font-bold text-stone-500">One prompt → plan with evidence, gates, and ₹0 local defaults. Stops at export.</p>
      <textarea className="mt-3 w-full rounded-lg border border-stone-200 px-3 py-2 text-sm" rows={3} value={prompt} onChange={(event) => setPrompt(event.target.value)} />
      <button className="mt-2 rounded-lg bg-stone-950 px-3 py-2 text-xs font-black text-white" onClick={() => void generate()}>Build production plan</button>
      {notice ? <p className="mt-2 text-xs font-bold text-amber-800">{notice}</p> : null}
      {plan ? (
        <pre className="mt-3 max-h-64 overflow-auto rounded-lg bg-stone-950 p-3 text-xs text-stone-100">{JSON.stringify(plan, null, 2)}</pre>
      ) : null}
    </section>
  );
}

export function ChannelAnalyticsPanel({ channelId }: { channelId: string | null }) {
  const [views, setViews] = useState("0");
  const [notice, setNotice] = useState<string | null>(null);
  const [summary, setSummary] = useState<string>("No analytics loaded.");

  async function sync() {
    if (!channelId) return;
    try {
      const data = await request<{ snapshots: unknown[]; proposal: { status: string; reason: string } }>(`/api/channels/${channelId}/analytics`, {
        method: "POST",
        body: JSON.stringify({
          action: "sync",
          snapshot: {
            id: `manual-${views}`,
            fetchedAt: new Date().toISOString(),
            platform: "youtube",
            windowStart: "2026-12-01T00:00:00.000Z",
            windowEnd: "2026-12-08T00:00:00.000Z",
            metrics: { views: Number(views) },
          },
        }),
      });
      setSummary(`${data.snapshots.length} stored snapshots. Proposal: ${data.proposal.status}. ${data.proposal.reason}`);
      setNotice("Manual metrics saved. Missing fields stay unavailable.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Analytics save failed.");
    }
  }

  return (
    <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
      <h3 className="font-black">Performance entry</h3>
      <p className="mt-1 text-xs font-bold text-stone-500">Manual local metrics. No live platform analytics call.</p>
      <div className="mt-3 flex gap-2">
        <input className="w-28 rounded-lg border border-stone-200 px-3 py-2 text-sm" value={views} onChange={(event) => setViews(event.target.value)} />
        <button className="rounded-lg bg-stone-950 px-3 py-2 text-xs font-black text-white" onClick={() => void sync()}>Save views</button>
      </div>
      <p className="mt-2 text-sm font-bold text-stone-600">{summary}</p>
      {notice ? <p className="mt-1 text-xs font-bold text-stone-500">{notice}</p> : null}
    </section>
  );
}

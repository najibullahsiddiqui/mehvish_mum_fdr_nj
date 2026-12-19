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
  const [prompt, setPrompt] = useState("Create an original 45-second engaging YouTube Short about why humans procrastinate, using an emotional hook, cinematic storytelling, natural narration and dynamic captions.");
  const [mode, setMode] = useState<"manual" | "approval" | "autonomous">("approval");
  const [plan, setPlan] = useState<Record<string, unknown> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function generate(action: "plan" | "produce") {
    if (!channelId) return;
    try {
      const data = await request<{ plan?: Record<string, unknown>; mockLlmBanner: string | null; projectId?: string; workflowId?: string }>(`/api/channels/${channelId}/director`, {
        method: "POST",
        body: JSON.stringify({ prompt, mode, action }),
      });
      if (data.plan) setPlan(data.plan);
      setNotice(
        data.mockLlmBanner ||
          (action === "produce"
            ? `Queued project ${data.projectId}. Workflow ${data.workflowId}. Export stops before publish.`
            : "Plan uses available local evidence only. Scores are not virality forecasts."),
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Creative Director failed.");
    }
  }

  return (
    <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
      <h3 className="font-black">Creative Director</h3>
      <p className="mt-1 text-xs font-bold text-stone-500">One prompt → evidence-grounded plan → optional produce. Stops at export. Mock text stays labeled mock.</p>
      <textarea className="mt-3 w-full rounded-lg border border-stone-200 px-3 py-2 text-sm" rows={3} value={prompt} onChange={(event) => setPrompt(event.target.value)} />
      <div className="mt-2 flex flex-wrap gap-2">
        <select className="rounded-lg border border-stone-200 px-3 py-2 text-xs font-black" value={mode} onChange={(event) => setMode(event.target.value as typeof mode)}>
          <option value="manual">Manual</option>
          <option value="approval">Approval</option>
          <option value="autonomous">Autonomous</option>
        </select>
        <button className="rounded-lg bg-stone-950 px-3 py-2 text-xs font-black text-white" onClick={() => void generate("plan")}>Build production plan</button>
        <button className="rounded-lg border border-stone-200 px-3 py-2 text-xs font-black" onClick={() => void generate("produce")}>Produce locally</button>
      </div>
      {notice ? <p className="mt-2 text-xs font-bold text-amber-800">{notice}</p> : null}
      {plan ? (
        <pre className="mt-3 max-h-64 overflow-auto rounded-lg bg-stone-950 p-3 text-xs text-stone-100">{JSON.stringify(plan, null, 2)}</pre>
      ) : null}
    </section>
  );
}

export function ChannelExperimentPanel({ channelId }: { channelId: string | null }) {
  const [name, setName] = useState("Hook pattern test");
  const [notice, setNotice] = useState<string | null>(null);
  const [items, setItems] = useState<Array<{ id: string; name: string; status: string }>>([]);

  async function load() {
    if (!channelId) return;
    const data = await request<{ experiments: Array<{ id: string; name: string; status: string }> }>(`/api/channels/${channelId}/experiments`);
    setItems(data.experiments);
  }

  async function create() {
    if (!channelId) return;
    try {
      await request(`/api/channels/${channelId}/experiments`, {
        method: "POST",
        body: JSON.stringify({ name, variable: "hook", hypothesis: "A specific hook outperforms a generic greeting. No virality claim." }),
      });
      await load();
      setNotice("Experiment saved. Results stay uncertain until published analytics exist.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Experiment save failed.");
    }
  }

  return (
    <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
      <h3 className="font-black">Content experiments</h3>
      <p className="mt-1 text-xs font-bold text-stone-500">Local hypotheses only. No automatic policy change.</p>
      <div className="mt-3 flex gap-2">
        <input className="flex-1 rounded-lg border border-stone-200 px-3 py-2 text-sm" value={name} onChange={(event) => setName(event.target.value)} />
        <button className="rounded-lg bg-stone-950 px-3 py-2 text-xs font-black text-white" onClick={() => void create()}>Save experiment</button>
      </div>
      {notice ? <p className="mt-2 text-xs font-bold text-stone-600">{notice}</p> : null}
      <ul className="mt-3 space-y-1 text-sm">{items.map((item) => <li key={item.id}>{item.name} · {item.status}</li>)}</ul>
    </section>
  );
}

export function ChannelAnalyticsPanel({ channelId }: { channelId: string | null }) {
  const [views, setViews] = useState("0");
  const [csvText, setCsvText] = useState("Views,CTR\n120,4.2");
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
      <textarea className="mt-3 w-full rounded-lg border border-stone-200 px-3 py-2 text-xs" rows={3} value={csvText} onChange={(event) => setCsvText(event.target.value)} />
      <button
        className="mt-2 rounded-lg border border-stone-200 px-3 py-2 text-xs font-black"
        onClick={() => {
          if (!channelId) return;
          void request(`/api/channels/${channelId}/analytics/import`, {
            method: "POST",
            body: JSON.stringify({ platform: "youtube", fileName: "studio.csv", csvText }),
          })
            .then(() => setNotice("CSV imported. Re-importing the same file is idempotent. Missing metrics stay unavailable."))
            .catch((err: unknown) => setNotice(err instanceof Error ? err.message : "CSV import failed."));
        }}
      >
        Import CSV
      </button>
      {notice ? <p className="mt-1 text-xs font-bold text-stone-500">{notice}</p> : null}
    </section>
  );
}

export function StorageHardwarePanel() {
  const [storageRoot, setStorageRoot] = useState("");
  const [storage, setStorage] = useState<Record<string, unknown> | null>(null);
  const [hardware, setHardware] = useState<Record<string, unknown> | null>(null);
  const [models, setModels] = useState<Array<{ modelId: string; installationStatus: string; benchmarkStatus: string; compatible?: boolean }>>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [useForMedia, setUseForMedia] = useState(false);

  async function refresh() {
    const [nextStorage, nextHardware, nextModels] = await Promise.all([
      request<Record<string, unknown>>("/api/local/storage"),
      request<Record<string, unknown>>("/api/local/hardware"),
      request<{ models: Array<{ modelId: string; installationStatus: string; benchmarkStatus: string; compatible?: boolean }> }>("/api/local/models"),
    ]);
    setStorage(nextStorage);
    setHardware(nextHardware);
    setModels(nextModels.models);
    if (typeof nextStorage.storageRoot === "string") setStorageRoot(nextStorage.storageRoot);
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refresh().catch((err: unknown) => setNotice(err instanceof Error ? err.message : "Storage check failed."));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function save() {
    try {
      const data = await request<{ note: string }>("/api/local/storage", {
        method: "POST",
        body: JSON.stringify({ storageRoot, initialize: true, useForMedia }),
      });
      setNotice(data.note);
      await refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not save storage root.");
    }
  }

  const warnings = Array.isArray(storage?.warnings) ? (storage?.warnings as string[]) : [];
  const volume = storage?.volume as { freeGb?: number; totalGb?: number } | undefined;
  const usage = storage?.usageGb as Record<string, number> | undefined;

  return (
    <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
      <h3 className="font-black">Portable storage and hardware</h3>
      <p className="mt-1 text-xs font-bold text-stone-500">Drive letters can change. Reconnect by path. External disk space is not RAM or VRAM.</p>
      {warnings.map((warning) => <p key={warning} className="mt-2 text-xs font-bold text-amber-800">{warning}</p>)}
      <div className="mt-3 flex gap-2">
        <input className="flex-1 rounded-lg border border-stone-200 px-3 py-2 text-sm" placeholder="External storage root, any drive letter" value={storageRoot} onChange={(event) => setStorageRoot(event.target.value)} />
        <button className="rounded-lg bg-stone-950 px-3 py-2 text-xs font-black text-white" onClick={() => void save()}>Save and initialize</button>
      </div>
      <label className="mt-2 flex items-center gap-2 text-xs font-bold text-stone-600">
        <input type="checkbox" checked={useForMedia} onChange={(event) => setUseForMedia(event.target.checked)} />
        Also use this drive for media, outputs, cache, and backups. Existing files are not moved automatically.
      </label>
      {storage ? (
        <ul className="mt-3 space-y-1 text-sm font-bold text-stone-600">
          <li>Media root: {String(storage.mediaRoot)}</li>
          <li>Connected: {storage.connected ? "yes" : "no"}</li>
          <li>Volume: {volume?.freeGb ?? "?"} GB free / {volume?.totalGb ?? "?"} GB</li>
          <li>Usage: media {usage?.media ?? 0} GB, models {usage?.models ?? 0} GB, cache {usage?.cache ?? 0} GB</li>
        </ul>
      ) : null}
      {hardware ? (
        <p className="mt-2 text-sm font-bold text-stone-600">
          Profile {String(hardware.profile)} · {String((hardware.cpu as { model?: string } | undefined)?.model || "CPU")} · {String((hardware.memory as { totalGb?: number } | undefined)?.totalGb || "?")} GB RAM
        </p>
      ) : null}
      <ul className="mt-3 space-y-1 text-xs font-bold text-stone-500">
        {models.slice(0, 8).map((model) => (
          <li key={model.modelId}>
            {model.modelId} · {model.installationStatus} · benchmark {model.benchmarkStatus} · {model.compatible === false ? "incompatible" : "fits or unverified"}
            <button className="ml-2 underline" onClick={() => void request("/api/local/models", { method: "POST", body: JSON.stringify({ modelId: model.modelId, action: "benchmark" }) }).then((data) => setNotice(JSON.stringify(data))).catch((err: unknown) => setNotice(err instanceof Error ? err.message : "Benchmark failed."))}>Benchmark</button>
          </li>
        ))}
      </ul>
      {notice ? <p className="mt-2 text-xs font-bold text-stone-600">{notice}</p> : null}
    </section>
  );
}

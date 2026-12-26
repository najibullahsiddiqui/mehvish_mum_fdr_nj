"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CATEGORIES, PLATFORMS, STYLES, type CategoryId, type PlatformId, type StyleId } from "@/lib/studio/types";
import { call, card, field, primary, secondary } from "./api";

const VOICES = [["am_fenrir", "Fenrir (male, US)"], ["am_michael", "Michael (male, US)"], ["am_puck", "Puck (male, US)"], ["bm_george", "George (male, UK)"], ["af_heart", "Heart (female, US)"], ["bf_emma", "Emma (female, UK)"]] as const;

type Run = { id: string; topic: string; platform?: PlatformId; style?: StyleId; status: string; step: string; stepStatus: string; note: string | null; done: number; total: number; error: string | null };
type Topic = { title: string; summary: string; views30d: number | null; url: string };

/** The content studio: choose a topic and a style, and follow each video. http://localhost:3132/studio */
export default function StudioPage() {
  const [form, setForm] = useState({ topic: "", platform: "youtube_shorts" as PlatformId, category: "explainer" as CategoryId, style: "stick" as StyleId, durationSec: 45, voice: "am_fenrir", speed: 0.92, mode: "autonomous" });
  const [runs, setRuns] = useState<Run[]>([]);
  const [alive, setAlive] = useState(true);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    call<{ runs: Run[]; workerAlive: boolean }>("/api/studio")
      .then((data) => { setRuns(data.runs); setAlive(data.workerAlive); })
      .catch((caught: Error) => setError(caught.message));
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [load]);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((current) => ({ ...current, [key]: value }));
  const setPlatform = (platform: PlatformId) => setForm((current) => ({ ...current, platform, durationSec: PLATFORMS[platform].defaultSec }));
  const setCategory = (category: CategoryId) =>
    setForm((current) => ({ ...current, category, style: category === "random_rooms" ? "puppet" : current.style === "puppet" ? "stick" : current.style }));

  const act = async (work: () => Promise<void>) => {
    setError("");
    setBusy(true);
    try { await work(); } catch (caught) { setError((caught as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="min-h-screen bg-[#f6f5f2] p-4 text-stone-950 md:p-8">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Link href="/" className="text-xs font-black text-stone-600">← Dashboard</Link>
            <h1 className="text-2xl font-black">Content Studio</h1>
          </div>
          <Link href="/library" className={secondary}>Media library and characters</Link>
        </div>
        {!alive && <p className="rounded-2xl bg-amber-100 p-3 text-sm font-bold">The video worker is not running, so queued videos will wait. Start the app with <code>npm run local:start</code>, or run <code>npm run workflow:run</code>.</p>}
        {error && <p role="alert" className="rounded-2xl bg-red-100 p-3 text-sm font-bold text-red-800">{error}</p>}

        <form className={`${card} space-y-4`} onSubmit={(event) => { event.preventDefault(); void act(async () => { await call("/api/studio", form); set("topic", ""); setTopics([]); load(); }); }}>
          <label className="block text-xs font-black">Topic
            <div className="mt-1 flex gap-2">
              <input className={field} required value={form.topic} onChange={(event) => set("topic", event.target.value)} placeholder={CATEGORIES[form.category].factual ? "e.g. Roman aqueduct" : "e.g. The robot takes the chores list literally"} />
              {CATEGORIES[form.category].factual && <button type="button" className={secondary} disabled={busy || form.topic.length < 2} onClick={() => void act(async () => setTopics(await call<Topic[]>("/api/studio/topics", { subject: form.topic })))}>Discover topics</button>}
            </div>
          </label>
          {topics.length > 0 && (
            <ul className="space-y-1 rounded-2xl bg-stone-50 p-3 text-sm">
              <li className="text-xs font-bold text-stone-500">Wikipedia readers in the last 30 days. Click one to use it.</li>
              {topics.map((topic) => (
                <li key={topic.title}>
                  <button type="button" className="text-left underline-offset-2 hover:underline" onClick={() => { set("topic", topic.title); setTopics([]); }}>
                    <b>{topic.title}</b> · {topic.views30d === null ? "no figure" : `${topic.views30d.toLocaleString("en")} views`} <span className="text-stone-500">{topic.summary.slice(0, 90)}…</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs font-black">Platform
              <select className={field} value={form.platform} onChange={(event) => setPlatform(event.target.value as PlatformId)}>{Object.entries(PLATFORMS).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}</select>
            </label>
            <label className="text-xs font-black">Category
              <select className={field} value={form.category} onChange={(event) => setCategory(event.target.value as CategoryId)}>{Object.entries(CATEGORIES).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}</select>
            </label>
            <label className="text-xs font-black">Visual style
              <select className={field} value={form.style} onChange={(event) => set("style", event.target.value as StyleId)}>
                {Object.entries(STYLES).filter(([id]) => (form.category === "random_rooms" ? id === "puppet" : id !== "puppet")).map(([id, item]) => <option key={id} value={id}>{item.label}{item.kind === "picture" ? " (AI stills)" : ""}</option>)}
              </select>
            </label>
            <label className="text-xs font-black">Length (seconds)
              <input type="number" className={field} min={PLATFORMS[form.platform].minSec} max={PLATFORMS[form.platform].maxSec} value={form.durationSec} onChange={(event) => set("durationSec", Number(event.target.value))} />
            </label>
            <label className="text-xs font-black">Narrator voice
              <select className={field} value={form.voice} onChange={(event) => set("voice", event.target.value)}>{VOICES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
            </label>
            <label className="text-xs font-black">Run
              <select className={field} value={form.mode} onChange={(event) => set("mode", event.target.value)}>
                <option value="autonomous">To the finished video</option>
                <option value="approval">Stop for my review at storyboard</option>
              </select>
            </label>
          </div>
          <div className="flex items-center gap-3">
            <button className={primary} disabled={busy}>Make video</button>
            <span className="text-xs text-stone-500">English only. Runs on this laptop; nothing is published.</span>
          </div>
        </form>

        <section className={card}>
          <h2 className="mb-2 font-black">Videos</h2>
          {runs.length === 0 && <p className="text-sm text-stone-500">No videos yet.</p>}
          <ul className="divide-y divide-stone-100">
            {runs.map((run) => (
              <li key={run.id} className="py-3">
                <Link href={`/studio/${run.id}`} className="font-black hover:underline">{run.topic}</Link>
                <p className="text-xs text-stone-500">
                  {run.platform ? PLATFORMS[run.platform].label : ""} · {run.style ? STYLES[run.style].label : ""} · <b>{run.status === "COMPLETED" ? "Finished" : run.stepStatus === "WAITING_REVIEW" ? "Waiting for your review" : `${run.status.toLowerCase()}: ${run.step}`}</b>
                  {run.note && run.status === "RUNNING" ? ` (${run.note})` : ""}
                </p>
                <div className="mt-1 h-1.5 rounded-full bg-stone-100"><div className="h-1.5 rounded-full bg-emerald-600" style={{ width: `${(run.done / run.total) * 100}%` }} /></div>
                {run.error && <p className="text-xs text-red-700">{run.error}</p>}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

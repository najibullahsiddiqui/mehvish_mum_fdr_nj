"use client";

import { Check, Copy, Download, ExternalLink, FileArchive, FolderOpen, Maximize, RefreshCw, Star } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LibraryStatus, LibraryVideo, MediaLibrary as Library } from "@/lib/media/library";
import { cn } from "@/lib/utils";

type ApiResult<T> = { ok: true; data: T; message?: string } | { ok: false; error: string };

export function fileUrl(filePath: string, download = false) {
  return `/api/library/file?path=${encodeURIComponent(filePath)}${download ? "&download=1" : ""}`;
}

const STATUS_STYLE: Record<LibraryStatus, { label: string; className: string }> = {
  "review-draft": { label: "Review draft", className: "bg-rose-50 text-rose-700 border-rose-200" },
  draft: { label: "Draft", className: "bg-amber-50 text-amber-800 border-amber-200" },
  approved: { label: "Approved", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  exported: { label: "Exported pack", className: "bg-sky-50 text-sky-700 border-sky-200" },
};

const FILTERS = [
  { key: "all", label: "All" },
  { key: "showcase", label: "Showcase" },
  { key: "draft", label: "Drafts" },
  { key: "review-draft", label: "Review drafts" },
  { key: "approved", label: "Approved" },
  { key: "exported", label: "Exported" },
] as const;
type Filter = (typeof FILTERS)[number]["key"];

function seconds(value: number | null) {
  if (value === null || !Number.isFinite(value)) return "";
  const minutes = Math.floor(value / 60);
  return `${minutes}:${String(Math.round(value % 60)).padStart(2, "0")}`;
}

async function call<T>(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  const payload = (await response.json()) as ApiResult<T>;
  if (!response.ok || !payload.ok) throw new Error(payload.ok ? "Request failed." : payload.error);
  return payload;
}

function StatusBadge({ status }: { status: LibraryStatus }) {
  const style = STATUS_STYLE[status];
  return <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-black uppercase tracking-wide", style.className)}>{style.label}</span>;
}

function Player({ video, onMessage }: { video: LibraryVideo; onMessage: (text: string) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rate, setRate] = useState(1);

  useEffect(() => {
    if (ref.current) ref.current.playbackRate = rate;
  }, [rate]);

  async function reveal() {
    try {
      await call("/api/library/reveal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: video.path }) });
      onMessage("Opened the containing folder in Explorer.");
    } catch (error) {
      onMessage(error instanceof Error ? error.message : "Could not open the folder.");
    }
  }

  async function copyPath() {
    await navigator.clipboard.writeText(video.path);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function exportZip() {
    if (!video.projectId || !video.channelId) return;
    setBusy(true);
    try {
      const placement = video.format === "long" ? "youtube_longform" : "youtube_shorts";
      const result = await call<{ id: string; zipPath: string }>(`/api/projects/${video.projectId}/export-package`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId: video.channelId, placement }),
      });
      onMessage(`${result.message ?? "Export package created."} Saved at ${result.data.zipPath}`);
    } catch (error) {
      onMessage(error instanceof Error ? error.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  }

  const portrait = (video.height ?? 16) > (video.width ?? 9);
  return (
    <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:p-5">
      <div className="flex flex-col gap-5 lg:flex-row">
        <div className={cn("mx-auto w-full shrink-0 overflow-hidden rounded-2xl bg-black", portrait ? "max-w-[340px]" : "max-w-[640px]")}>
          {video.exists ? (
            <video
              key={video.path}
              ref={ref}
              className={cn("w-full bg-black", portrait ? "aspect-[9/16]" : "aspect-video")}
              src={fileUrl(video.path)}
              poster={video.thumbnailPath ? fileUrl(video.thumbnailPath) : undefined}
              controls
              preload="metadata"
              playsInline
            />
          ) : (
            <div className="flex aspect-[9/16] items-center justify-center p-6 text-center text-sm font-bold text-stone-300">The file is missing at its recorded path.</div>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-4">
          <div>
            <div className="flex flex-wrap items-center gap-2"><StatusBadge status={video.status} /><span className="rounded-full border border-stone-200 px-2 py-0.5 text-[10px] font-black uppercase text-stone-500">{video.location === "staging" ? "C: staging" : video.location === "external" ? "External D:" : "Other"}</span>{video.durationSec ? <span className="text-xs font-bold text-stone-500">{seconds(video.durationSec)}</span> : null}</div>
            <h3 className="mt-2 text-xl font-black">{video.title}</h3>
            <p className="text-sm font-bold text-stone-500">{video.subtitle}</p>
            <p className="mt-1 text-xs font-bold text-stone-500">{video.statusNote}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => ref.current?.requestFullscreen?.()} className="inline-flex h-9 items-center gap-2 rounded-lg bg-stone-950 px-3 text-xs font-black text-white"><Maximize className="h-4 w-4" />Fullscreen</button>
            <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-stone-200 px-3 text-xs font-black">Speed
              <select value={rate} onChange={(event) => setRate(Number(event.target.value))} className="bg-transparent">{[0.5, 0.75, 1, 1.25, 1.5, 2].map((value) => <option key={value} value={value}>{value}x</option>)}</select>
            </label>
            <a href={fileUrl(video.path, true)} className="inline-flex h-9 items-center gap-2 rounded-lg border border-stone-200 px-3 text-xs font-black"><Download className="h-4 w-4" />Download MP4</a>
            <button onClick={() => void reveal()} className="inline-flex h-9 items-center gap-2 rounded-lg border border-stone-200 px-3 text-xs font-black"><FolderOpen className="h-4 w-4" />Open folder</button>
            <button onClick={() => void copyPath()} className="inline-flex h-9 items-center gap-2 rounded-lg border border-stone-200 px-3 text-xs font-black">{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? "Copied" : "Copy path"}</button>
            {video.exportZipPath ? (
              <a href={fileUrl(video.exportZipPath, true)} className="inline-flex h-9 items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-black text-sky-800"><FileArchive className="h-4 w-4" />Download export ZIP</a>
            ) : video.projectId ? (
              <button disabled={busy} onClick={() => void exportZip()} className="inline-flex h-9 items-center gap-2 rounded-lg border border-stone-200 px-3 text-xs font-black disabled:opacity-50"><FileArchive className="h-4 w-4" />{busy ? "Exporting…" : "Export ZIP (manual publishing pack)"}</button>
            ) : null}
          </div>
          <div className="break-all rounded-xl bg-stone-50 p-3 font-mono text-[11px] text-stone-600">{video.path}</div>
          {video.playback ? (
            <div className={cn("rounded-xl border p-3 text-xs font-bold", video.playback.browserSafe ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900")}>
              {video.playback.browserSafe
                ? `Browser-safe MP4: ${video.playback.videoCodec} ${video.playback.pixelFormat ?? ""}, ${video.playback.audioCodec ?? "no audio"}, index at the front.`
                : `Playback risk: ${video.playback.problems.join("; ")}.`}
            </div>
          ) : null}
          {video.artifacts.length ? (
            <div>
              <div className="mb-2 text-xs font-black uppercase tracking-wider text-stone-400">Files with this video</div>
              <div className="flex flex-wrap gap-2">{video.artifacts.map((artifact) => <a key={artifact.path} href={fileUrl(artifact.path, artifact.path.endsWith(".zip"))} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-black text-stone-700 hover:bg-stone-50"><ExternalLink className="h-3.5 w-3.5" />{artifact.label}</a>)}</div>
            </div>
          ) : null}
        </div>
      </div>
      <CreativePanels video={video} />
    </div>
  );
}

type GateResult = { criterion: string; score: number; pass: boolean; evidence: string[]; correction?: { action: string } };
type CreativeReport = {
  disclaimer: string;
  pass: boolean;
  overall: number;
  results: GateResult[];
  rounds?: Array<{ round: number; overall: number; pass: boolean; failed: string[]; correctionsApplied: string[] }>;
  limitations?: string[];
  writer?: { hooks?: Array<{ hook: string; score: number }> } | null;
};
type StoryboardFile = { shots: Array<{ id: string; beatRole: string; type: string; camera: string; narration: string; image?: string; foreground?: string | null; attempts?: Array<{ attempt: number; accepted: boolean; reasons: string[]; clip?: { promptSimilarity?: number } | null }> }> };
type PublishingPack = { status: string; titleOptions: string[]; description: string; hashtags: string[]; pinnedComment?: string; checklist: string[]; aiDisclosure?: { alteredOrSyntheticContentLabel?: string } };

const CRITERION_LABEL: Record<string, string> = {
  firstThreeSeconds: "First three seconds",
  hookAndVisualRelevance: "Hook and visual relevance",
  narrativeCoherence: "Narrative coherence",
  visualDefectsAndConsistency: "Visual defects and consistency",
  pacingAndVariety: "Editing pace and variety",
  captionReadability: "Caption readability",
  narration: "Narration",
  emotionalEngagement: "Emotional structure",
  endingAndPayoff: "Ending and payoff",
};

/** Reads the creative files beside a render (report, storyboard, script, publishing pack) and shows them inline. */
function CreativePanels({ video }: { video: LibraryVideo }) {
  const find = (name: string) => video.artifacts.find((artifact) => artifact.path.toLowerCase().endsWith(name))?.path ?? null;
  const reportPath = find("creative-report.json");
  const storyboardPath = find("storyboard.json");
  const scriptPath = find("script.md");
  const packPath = find("publishing-pack.json");
  const [tab, setTab] = useState<"report" | "storyboard" | "script" | "pack">("report");
  const [data, setData] = useState<{ key: string; report: CreativeReport | null; storyboard: StoryboardFile | null; script: string | null; pack: PublishingPack | null } | null>(null);
  const key = [reportPath, storyboardPath, scriptPath, packPath].join("|");

  useEffect(() => {
    if (!reportPath && !storyboardPath && !scriptPath && !packPath) return;
    let active = true;
    const json = async <T,>(filePath: string | null) => (filePath ? ((await (await fetch(fileUrl(filePath))).json()) as T) : null);
    void Promise.all([
      json<CreativeReport>(reportPath).catch(() => null),
      json<StoryboardFile>(storyboardPath).catch(() => null),
      scriptPath ? fetch(fileUrl(scriptPath)).then((response) => response.text()).catch(() => null) : Promise.resolve(null),
      json<PublishingPack>(packPath).catch(() => null),
    ]).then(([report, storyboard, script, pack]) => {
      if (active) setData({ key, report, storyboard, script, pack });
    });
    return () => {
      active = false;
    };
  }, [key, reportPath, storyboardPath, scriptPath, packPath]);

  if (!reportPath && !storyboardPath && !scriptPath && !packPath) return null;
  const current = data?.key === key ? data : null;
  const tabs = [
    { key: "report" as const, label: "Creative report", show: Boolean(reportPath) },
    { key: "storyboard" as const, label: "Storyboard", show: Boolean(storyboardPath) },
    { key: "script" as const, label: "Script", show: Boolean(scriptPath) },
    { key: "pack" as const, label: "Publishing pack", show: Boolean(packPath) },
  ].filter((item) => item.show);
  return (
    <div className="mt-5 border-t border-stone-100 pt-4">
      <div className="mb-3 flex flex-wrap gap-2">{tabs.map((item) => <button key={item.key} onClick={() => setTab(item.key)} className={cn("rounded-full border px-3 py-1.5 text-xs font-black", tab === item.key ? "border-stone-950 bg-stone-950 text-white" : "border-stone-200 text-stone-600")}>{item.label}</button>)}</div>
      {!current ? <p className="text-xs font-bold text-stone-400">Loading…</p> : null}
      {current && tab === "report" && current.report ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className={cn("rounded-full border px-2.5 py-1 text-xs font-black", current.report.pass ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-800")}>{current.report.pass ? "Creative gate passed" : "Creative gate: needs work"}</span>
            <span className="text-sm font-black">Craft score {current.report.overall}/5</span>
          </div>
          <p className="text-xs font-bold text-stone-500">{current.report.disclaimer}</p>
          <div className="grid gap-2 md:grid-cols-2">
            {current.report.results.map((item) => (
              <div key={item.criterion} className={cn("rounded-xl border p-3", item.pass ? "border-stone-200" : "border-amber-300 bg-amber-50/50")}>
                <div className="flex items-center justify-between gap-2"><span className="text-sm font-black">{CRITERION_LABEL[item.criterion] ?? item.criterion}</span><span className={cn("text-sm font-black", item.pass ? "text-emerald-700" : "text-amber-700")}>{item.score}/5</span></div>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] font-semibold text-stone-600">{item.evidence.map((line) => <li key={line}>{line}</li>)}</ul>
                {item.correction ? <p className="mt-1 text-[11px] font-black text-amber-800">Correction: {item.correction.action}</p> : null}
              </div>
            ))}
          </div>
          {current.report.rounds && current.report.rounds.length > 1 ? (
            <div className="text-xs font-bold text-stone-600">{current.report.rounds.map((round) => <p key={round.round}>Round {round.round}: {round.overall}/5{round.failed.length ? `, failed ${round.failed.join(", ")}` : ", passed"}{round.correctionsApplied.length ? `; then ${round.correctionsApplied.join("; ")}` : ""}</p>)}</div>
          ) : null}
          {current.report.writer?.hooks?.length ? <div className="text-xs font-bold text-stone-600"><div className="mb-1 font-black uppercase tracking-wider text-stone-400">Hook variants (best first)</div>{current.report.writer.hooks.map((hook) => <p key={hook.hook}>{hook.score}/10 · {hook.hook}</p>)}</div> : null}
          {current.report.limitations?.length ? <ul className="list-disc pl-4 text-[11px] font-bold text-stone-500">{current.report.limitations.map((line) => <li key={line}>{line}</li>)}</ul> : null}
        </div>
      ) : null}
      {current && tab === "storyboard" && current.storyboard ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {current.storyboard.shots.map((shot) => {
            const chosen = shot.attempts?.find((attempt) => shot.image?.includes(`try${attempt.attempt}`));
            return (
              <figure key={shot.id} className="overflow-hidden rounded-xl border border-stone-200">
                {shot.image ? <img src={fileUrl(shot.image)} alt={shot.narration} className="aspect-[2/3] w-full object-cover" loading="lazy" /> : null}
                <figcaption className="space-y-0.5 p-2 text-[10px] font-bold text-stone-600">
                  <div className="font-black text-stone-900">{shot.id} · {shot.beatRole} · {shot.type}</div>
                  <div>{shot.camera}{shot.foreground ? " · parallax" : ""} · {shot.attempts?.length ?? 1} tries</div>
                  {chosen ? <div className={chosen.accepted ? "text-emerald-700" : "text-amber-700"}>{chosen.accepted ? `passed, CLIP ${chosen.clip?.promptSimilarity ?? "n/a"}` : chosen.reasons.join("; ")}</div> : null}
                  <div className="line-clamp-3 text-stone-500">{shot.narration}</div>
                </figcaption>
              </figure>
            );
          })}
        </div>
      ) : null}
      {current && tab === "script" && current.script ? <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap rounded-xl bg-stone-50 p-3 text-xs text-stone-700">{current.script}</pre> : null}
      {current && tab === "pack" && current.pack ? (
        <div className="space-y-2 text-xs font-bold text-stone-700">
          <p className="font-black text-amber-800">{current.pack.status}</p>
          <div><span className="font-black">Title options:</span><ul className="list-disc pl-4">{current.pack.titleOptions.map((title) => <li key={title}>{title}</li>)}</ul></div>
          <div><span className="font-black">Description:</span><pre className="mt-1 whitespace-pre-wrap rounded-lg bg-stone-50 p-2 font-sans">{current.pack.description}</pre></div>
          <p><span className="font-black">Hashtags:</span> {current.pack.hashtags.join(" ")}</p>
          {current.pack.pinnedComment ? <p><span className="font-black">Pinned comment:</span> {current.pack.pinnedComment}</p> : null}
          {current.pack.aiDisclosure?.alteredOrSyntheticContentLabel ? <p className="text-rose-700">{current.pack.aiDisclosure.alteredOrSyntheticContentLabel}</p> : null}
          <div><span className="font-black">Manual upload checklist:</span><ol className="list-decimal pl-4">{current.pack.checklist.map((item) => <li key={item}>{item}</li>)}</ol></div>
        </div>
      ) : null}
    </div>
  );
}

function CharacterGallery({ library, onChanged, onMessage }: { library: Library; onChanged: () => void; onMessage: (text: string) => void }) {
  async function makePrimary(assetId: string) {
    try {
      await call(`/api/random-rooms/references/${assetId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isPrimary: true }) });
      onMessage("Primary look updated. New keyframes will use it.");
      onChanged();
    } catch (error) {
      onMessage(error instanceof Error ? error.message : "Could not update the primary look.");
    }
  }
  const characters = library.characters.filter((character) => character.looks.length);
  if (!characters.length) return <div className="rounded-2xl border border-dashed border-stone-300 p-6 text-sm font-bold text-stone-500">No character looks yet. Generate candidates in Random Rooms → References.</div>;
  return (
    <div className="space-y-6">
      {characters.map((character) => (
        <div key={character.id}>
          <div className="mb-2 flex items-baseline gap-2"><h4 className="text-lg font-black">{character.name}</h4><span className="text-xs font-bold text-stone-500">{character.looks.length} looks · {character.looks.some((look) => look.isPrimary) ? "primary chosen" : "no primary yet: keyframes use the oldest candidate"}</span></div>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {character.looks.map((look) => (
              <figure key={look.assetId} className={cn("w-40 shrink-0 overflow-hidden rounded-2xl border bg-white", look.isPrimary ? "border-emerald-400 ring-2 ring-emerald-200" : "border-stone-200")}>
                <a href={fileUrl(look.path)} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element -- local file route, no optimizer */}
                  <img src={fileUrl(look.path)} alt={`${character.name} look`} className="aspect-[4/7] w-full bg-stone-100 object-cover" loading="lazy" />
                </a>
                <figcaption className="space-y-1 p-2">
                  <div className="text-[10px] font-black uppercase text-stone-500">{look.isPrimary ? "Primary" : look.candidate ? "Candidate" : look.status}{look.note ? ` · ${look.note}` : ""}</div>
                  {look.lookMatch ? <div title={`CLIP: similarity to "${look.lookMatch.brief}" minus similarity to a tall humanoid robot. Evidence for your pick, not a pick.`} className={cn("text-[10px] font-bold", look.lookMatch.margin > 0 ? "text-emerald-700" : "text-amber-700")}>Brief match {look.lookMatch.margin > 0 ? "+" : ""}{look.lookMatch.margin}</div> : null}
                  {look.isPrimary ? <div className="inline-flex items-center gap-1 text-[11px] font-black text-emerald-700"><Star className="h-3.5 w-3.5" />In use</div> : <button onClick={() => void makePrimary(look.assetId)} className="w-full rounded-lg border border-stone-200 px-2 py-1 text-[11px] font-black hover:bg-stone-50">Make primary</button>}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function MediaLibrary() {
  const [library, setLibrary] = useState<Library | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // State is only set after the request settles, so the initial load never sets state synchronously in an effect.
  const load = useCallback(async () => {
    try {
      const result = await call<Library>("/api/library");
      setLibrary(result.data);
      setSelectedKey((current) => current ?? result.data.videos.find((video) => video.kind === "showcase")?.key ?? result.data.videos[0]?.key ?? null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load the media library.");
    } finally {
      setLoading(false);
    }
  }, []);

  const refresh = useCallback(() => {
    setLoading(true);
    void load();
  }, [load]);

  useEffect(() => {
    let active = true;
    call<Library>("/api/library")
      .then((result) => {
        if (!active) return;
        setLibrary(result.data);
        setSelectedKey(result.data.videos.find((video) => video.kind === "showcase")?.key ?? result.data.videos[0]?.key ?? null);
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : "Could not load the media library.");
      });
    return () => {
      active = false;
    };
  }, []);

  const visible = useMemo(() => {
    if (!library) return [];
    if (filter === "all") return library.videos;
    if (filter === "showcase") return library.videos.filter((video) => video.kind === "showcase");
    return library.videos.filter((video) => video.status === filter);
  }, [library, filter]);
  const selected = library?.videos.find((video) => video.key === selectedKey) ?? null;

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm lg:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-black">Media library</h2>
            <p className="text-sm font-medium text-stone-500">Every video the studio made, with its status. Drafts are not approved; review drafts can never be exported; exported packs are for manual upload only. Nothing here publishes.</p>
          </div>
          <button onClick={refresh} className="inline-flex h-9 items-center gap-2 rounded-lg border border-stone-200 px-3 text-xs font-black"><RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />Refresh</button>
        </div>
        {library ? <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-bold text-stone-500">{library.roots.map((root) => <span key={root.path} className="rounded-full bg-stone-100 px-2.5 py-1">{root.role === "write" ? "Saving to" : "Also reading"} {root.path}{root.available ? "" : " (unavailable)"}</span>)}</div> : null}
        {message ? <div className="mt-3 rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs font-bold text-stone-700">{message}</div> : null}
      </section>

      {selected ? <Player video={selected} onMessage={setMessage} /> : null}

      <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm lg:p-6">
        <div className="mb-4 flex flex-wrap gap-2">{FILTERS.map((item) => <button key={item.key} onClick={() => setFilter(item.key)} className={cn("rounded-full px-3 py-1.5 text-xs font-black", filter === item.key ? "bg-stone-950 text-white" : "border border-stone-200 text-stone-600")}>{item.label}{library ? ` (${item.key === "all" ? library.videos.length : item.key === "showcase" ? library.videos.filter((v) => v.kind === "showcase").length : library.videos.filter((v) => v.status === item.key).length})` : ""}</button>)}</div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((video) => (
            <button key={video.key} onClick={() => setSelectedKey(video.key)} className={cn("flex gap-3 rounded-2xl border p-2 text-left transition hover:bg-stone-50", selectedKey === video.key ? "border-stone-950" : "border-stone-200")}>
              <div className="h-24 w-14 shrink-0 overflow-hidden rounded-lg bg-stone-200">
                {/* eslint-disable-next-line @next/next/no-img-element -- local file route, no optimizer */}
                {video.thumbnailPath ? <img src={fileUrl(video.thumbnailPath)} alt="" className="h-full w-full object-cover" loading="lazy" /> : null}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <StatusBadge status={video.status} />
                <div className="line-clamp-2 text-sm font-black">{video.title}</div>
                <div className="truncate text-[11px] font-bold text-stone-500">{video.subtitle}</div>
                <div className="text-[11px] font-bold text-stone-400">{new Date(video.createdAt).toLocaleString()} {video.durationSec ? `· ${seconds(video.durationSec)}` : ""}{video.exists ? "" : " · missing"}</div>
              </div>
            </button>
          ))}
          {library && !visible.length ? <div className="col-span-full rounded-2xl border border-dashed border-stone-300 p-6 text-center text-sm font-bold text-stone-500">Nothing in this group yet.</div> : null}
        </div>
      </section>

      <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm lg:p-6">
        <h3 className="mb-1 text-lg font-black">Character looks</h3>
        <p className="mb-4 text-sm font-medium text-stone-500">Choosing a primary look is your decision; keyframes follow it. Nothing is chosen automatically.</p>
        {library ? <CharacterGallery library={library} onChanged={refresh} onMessage={setMessage} /> : null}
      </section>
    </div>
  );
}

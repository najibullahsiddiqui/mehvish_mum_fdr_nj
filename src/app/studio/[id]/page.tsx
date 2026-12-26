"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { runDetail } from "@/lib/studio/service";
import { call, card, field, fileUrl, primary, secondary } from "../api";

type Detail = Awaited<ReturnType<typeof runDetail>>;
type Scene = Detail["scenes"][number];

function SceneRow({ scene, locked, onRedo }: { scene: Scene; locked: boolean; onRedo: (body: { narration?: string; visual?: string }) => void }) {
  const [open, setOpen] = useState(false);
  const [narration, setNarration] = useState(scene.narration);
  const [visual, setVisual] = useState(scene.environment);
  return (
    <li className="flex gap-3 py-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {scene.preview ? <img alt="" className="h-20 w-32 shrink-0 rounded-lg border border-stone-200 object-contain" src={fileUrl(scene.preview)} /> : <div className="h-20 w-32 shrink-0 rounded-lg bg-stone-100" />}
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-black text-stone-400 uppercase">{scene.id} · {scene.beat} · {scene.framing} shot · camera {scene.camera} · {scene.transition}{scene.sfx !== "none" ? ` · ${scene.sfx}` : ""}</p>
        <p className="text-sm">{scene.speaker && <b>{scene.speaker}: </b>}{scene.narration}</p>
        <button className="text-xs font-black text-stone-500 underline" onClick={() => setOpen(!open)}>{open ? "Close" : "Change this scene"}</button>
        {open && (
          <div className="mt-2 space-y-2">
            <textarea className={field} rows={2} value={narration} onChange={(event) => setNarration(event.target.value)} />
            <input className={field} value={visual} onChange={(event) => setVisual(event.target.value)} placeholder="What the picture should show" />
            <button className={secondary} disabled={locked} onClick={() => onRedo({ narration: narration === scene.narration ? undefined : narration, visual: visual === scene.environment ? undefined : visual })}>Regenerate this scene</button>
          </div>
        )}
      </div>
    </li>
  );
}

export default function StudioVideoPage() {
  const { id } = useParams<{ id: string }>();
  const [video, setVideo] = useState<Detail | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    call<Detail>(`/api/studio/${id}`).then(setVideo).catch((caught: Error) => setError(caught.message));
  }, [id]);
  useEffect(() => {
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [load]);

  const send = (body: object) => {
    setError("");
    call(`/api/studio/${id}`, body).then(load).catch((caught: Error) => setError(caught.message));
  };

  if (!video) return <p className="p-8 text-sm">{error || "Loading…"}</p>;
  const busy = video.status === "QUEUED" || video.status === "RUNNING";
  const waiting = video.steps.some((step) => step.status === "WAITING_REVIEW");

  return (
    <div className="min-h-screen bg-[#f6f5f2] p-4 text-stone-950 md:p-8">
      <div className="mx-auto max-w-4xl space-y-5">
        <div>
          <Link href="/studio" className="text-xs font-black text-stone-600">← All videos</Link>
          <h1 className="text-2xl font-black">{video.title}</h1>
          <p className="text-xs text-stone-500">{video.request.platform} · {video.request.category} · {video.request.style} · asked for {video.request.durationSec} s</p>
        </div>
        {error && <p role="alert" className="rounded-2xl bg-red-100 p-3 text-sm font-bold text-red-800">{error}</p>}
        {!video.workerAlive && busy && <p className="rounded-2xl bg-amber-100 p-3 text-sm font-bold">The video worker is not running. Run <code>npm run workflow:run</code>.</p>}

        <section className={card}>
          <ol className="flex flex-wrap gap-2 text-xs font-black">
            {video.steps.map((step) => (
              <li key={step.name} className={`rounded-full px-3 py-1 ${step.status === "COMPLETED" ? "bg-emerald-100 text-emerald-800" : step.status === "FAILED" ? "bg-red-100 text-red-800" : step.status === "RUNNING" || step.status === "WAITING_REVIEW" ? "bg-amber-100" : "bg-stone-100 text-stone-500"}`}>
                {step.name}{step.status === "RUNNING" && step.note ? `: ${step.note}` : ""}
              </li>
            ))}
          </ol>
          {video.error && <p className="mt-2 text-sm text-red-700">{video.error}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {busy && <button className={secondary} onClick={() => send({ action: "pause" })}>Pause</button>}
            {video.status === "PAUSED" && <button className={primary} onClick={() => send({ action: "resume" })}>{waiting ? "Storyboard is good, continue" : "Resume"}</button>}
            {(busy || video.status === "PAUSED") && <button className={secondary} onClick={() => send({ action: "cancel" })}>Cancel</button>}
            {(video.status === "FAILED" || video.status === "UNKNOWN") && <button className={primary} onClick={() => send({ action: "retry" })}>Retry from the failed step</button>}
          </div>
        </section>

        {video.video && (
          <section className={`${card} space-y-3`}>
            <video controls preload="metadata" className="max-h-[70vh] w-full rounded-2xl bg-black" src={fileUrl(video.video)} />
            <div className="flex flex-wrap gap-2">
              <a className={secondary} href={fileUrl(video.video, true)}>Download MP4</a>
              {video.thumbnail && <a className={secondary} href={fileUrl(video.thumbnail, true)}>Thumbnail</a>}
              {video.captions && <a className={secondary} href={fileUrl(video.captions, true)}>Captions (SRT)</a>}
              {video.publishingPack && <a className={secondary} href={fileUrl(video.publishingPack, true)}>Publishing pack</a>}
              {video.approvedAt ? <span className="self-center text-xs font-black text-emerald-700">Approved {video.approvedAt.slice(0, 10)}</span> : video.status === "COMPLETED" && <button className={primary} onClick={() => send({ action: "approve" })}>Approve</button>}
            </div>
            {video.quality && (
              <div className="grid gap-3 text-xs sm:grid-cols-2">
                <div>
                  <p className="font-black">Technical checks: {video.quality.technical.passed ? "pass" : "FAIL"} ({video.quality.actualSec} s of {video.quality.targetSec} s asked)</p>
                  <ul>{video.quality.technical.checks.map((check) => <li key={check.code} className={check.pass ? "text-stone-500" : "font-bold text-red-700"}>{check.code}: {String(check.value ?? "")}</li>)}</ul>
                </div>
                <div>
                  <p className="font-black">Creative checks: {video.quality.creative.passed ? "pass" : "needs a look"}</p>
                  <ul>{video.quality.creative.checks.map((check) => <li key={check.criterion} className={check.pass ? "text-stone-500" : "font-bold text-amber-700"}>{check.criterion}: {check.evidence}{!check.pass && check.scenes.length ? ` [${check.scenes.slice(0, 8).join(", ")}]` : ""}</li>)}</ul>
                </div>
              </div>
            )}
          </section>
        )}

        {video.brief && (
          <section className={`${card} text-sm`}>
            <h2 className="font-black">Research brief</h2>
            <p>{video.brief.videoPromise}</p>
            <p className="text-xs text-stone-500">Covers: {video.brief.mainPoints.join(", ")}</p>
            {video.sources.map((source) => <p key={source.id} className="text-xs"><a className="underline" href={source.url} target="_blank" rel="noreferrer">{source.title}</a> ({source.license})</p>)}
          </section>
        )}

        {video.scenes.length > 0 && (
          <section className={card}>
            <h2 className="font-black">Storyboard ({video.scenes.length} scenes)</h2>
            <ul className="divide-y divide-stone-100">{video.scenes.map((scene) => <SceneRow key={`${scene.id}-${scene.narration}`} scene={scene} locked={busy} onRedo={(body) => send({ action: "regenerate", sceneId: scene.id, ...body })} />)}</ul>
          </section>
        )}

        {video.uploadPack && (
          <section className={`${card} text-sm`}>
            <h2 className="font-black">Publishing pack</h2>
            <p className="font-bold">{video.uploadPack.finalTitle}</p>
            <pre className="mt-2 rounded-xl bg-stone-50 p-3 text-xs whitespace-pre-wrap">{video.uploadPack.description}</pre>
          </section>
        )}
      </div>
    </div>
  );
}

import Link from "next/link";
import { ApproveButton } from "./ApproveButton";
import { listStudio } from "@/lib/explainer/studio";

export const dynamic = "force-dynamic";

const fileUrl = (path: string) => `/api/library/file?path=${encodeURIComponent(path)}`;
const minutes = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
const card = "rounded-3xl border border-stone-200 bg-white p-5 shadow-sm";

/** Explainer videos: plan, script checks, sources, renders and approval. http://localhost:3132/studio */
export default async function StudioPage() {
  const { plan, scripts } = await listStudio();
  return (
    <div className="min-h-screen bg-[#f6f5f2] p-4 text-stone-950 md:p-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <Link href="/" className="text-xs font-black text-stone-600">← Back to the studio</Link>
        <h1 className="text-2xl font-black">Explainer Studio</h1>

        <section className={card}>
          <h2 className="mb-3 font-black">Content plan</h2>
          <table className="w-full text-left text-sm">
            <tbody>
              {plan.map((item) => (
                <tr key={`${item.date}-${item.title}`} className="border-t border-stone-100">
                  <td className="py-2 pr-3 font-bold whitespace-nowrap">{item.date}</td>
                  <td className="py-2 pr-3">{item.title}{item.note && <span className="block text-xs text-stone-500">{item.note}</span>}</td>
                  <td className="py-2 pr-3 text-stone-500">{item.format}</td>
                  <td className="py-2 font-bold">{item.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {scripts.map((script) =>
          "invalid" in script ? (
            <section key={script.id} className={card}><h2 className="font-black">{script.id}</h2><p className="text-sm text-red-700">{script.invalid}</p></section>
          ) : (
            <section key={script.id} className={`${card} space-y-4`}>
              <div>
                <h2 className="text-lg font-black">{script.title}</h2>
                <p className="text-xs font-bold text-stone-500">{script.format} · about {minutes(script.estimatedSec)} · {script.scenes.length} scenes · {script.sources.length} sources</p>
                <p className={`mt-1 text-sm font-black ${script.problems.length ? "text-red-700" : "text-emerald-700"}`}>
                  {script.problems.length ? `Script blocked: ${script.problems.length} problem(s)` : "Script checks pass"}
                  {script.technicalPass === false && <span className="text-red-700"> · render failed technical checks</span>}
                  {script.technicalPass === true && " · render checks pass"}
                </p>
                <ul className="mt-1 text-xs text-stone-600">
                  {script.problems.map((p, i) => <li key={`p${i}`}>{p.scene}: {p.code} ({p.evidence})</li>)}
                  {script.warnings.map((w, i) => <li key={`w${i}`}>Note, {w.scene}: {w.code} ({w.evidence})</li>)}
                </ul>
              </div>

              {script.video ? <video controls preload="metadata" className="w-full rounded-2xl bg-black" src={fileUrl(script.video)} /> : <p className="text-sm text-stone-500">Not rendered yet.</p>}
              <div className="flex flex-wrap items-start gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {script.thumbnail && <img alt="Thumbnail" className="w-80 rounded-xl border border-stone-200" src={fileUrl(script.thumbnail)} />}
                {script.short && <video controls preload="metadata" className="h-96 rounded-xl bg-black" src={fileUrl(script.short)} />}
              </div>

              <details>
                <summary className="cursor-pointer text-sm font-black">Script and sources</summary>
                <ol className="mt-2 space-y-2 text-sm">
                  {script.scenes.map((scene) => <li key={scene.id}><span className="text-xs font-black text-stone-400 uppercase">{scene.beat ?? scene.id}</span><br />{scene.narration} {scene.sources.length > 0 && <span className="text-xs text-stone-500">[{scene.sources.join(", ")}]</span>}</li>)}
                </ol>
                <ul className="mt-3 space-y-2 text-sm">
                  {script.sources.map((source) => <li key={source.id}><b>{source.id}</b>: <a className="underline" href={source.url} target="_blank" rel="noreferrer">{source.title}</a><span className="block text-xs text-stone-500">{source.note}</span></li>)}
                </ul>
              </details>
              {script.description && <details><summary className="cursor-pointer text-sm font-black">Description to paste</summary><pre className="mt-2 rounded-xl bg-stone-50 p-3 text-xs whitespace-pre-wrap">{script.description}</pre></details>}

              {script.video && (script.approvedAt
                ? <p className="text-sm font-black text-emerald-700">Approved on {script.approvedAt.slice(0, 10)}. Upload is still yours to do.</p>
                : <ApproveButton id={script.id} />)}
            </section>
          ),
        )}
      </div>
    </div>
  );
}

"use client";

import { CheckCircle2, Loader2, Sparkles, Star, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";

type ApiEnvelope<T> = { ok: true; data: T } | { ok: false; error: string };

type ReferenceAsset = {
  id: string;
  assetType: string;
  status: string;
  isPrimary: boolean;
  mimeType: string | null;
  createdAt: string;
};

async function jsonRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = (await response.json()) as ApiEnvelope<T>;
  if (!response.ok || !payload.ok) throw new Error(payload.ok ? "Request failed." : payload.error);
  return payload.data;
}

type OwnerProps = {
  ownerType: "character" | "room";
  ownerId: string;
  label: string;
};

export function ReferenceManager(props: OwnerProps) {
  return <OwnerReferences key={JSON.stringify([props.ownerType, props.ownerId])} {...props} />;
}

// A remounted owner must read after its previous write has settled.
const writes = new Map<string, Promise<unknown>>();

function OwnerReferences(props: OwnerProps) {
  const [assets, setAssets] = useState<ReferenceAsset[]>([]);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const url = "/api/random-rooms/references?" + new URLSearchParams({
    ownerType: props.ownerType, ownerId: props.ownerId,
  });
  const lifetime = useRef({ active: false, pending: false });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const session = lifetime.current;
    session.active = true;
    void Promise.resolve(writes.get(url)).catch(() => undefined).then(async () => {
      if (signal.aborted) return;
      const rows = await jsonRequest<ReferenceAsset[]>(url, { signal });
      if (!signal.aborted) setAssets(rows);
    }).catch((error: unknown) => {
      if (!signal.aborted) setNotice(error instanceof Error ? error.message : "Could not load references.");
    }).finally(() => {
      if (!signal.aborted) setBusy(false);
    });
    return () => {
      session.active = false;
      controller.abort();
    };
  }, [url, lifetime]);

  async function mutate(endpoint: string, init: RequestInit) {
    if (!lifetime.current.active || lifetime.current.pending || busy) return;
    lifetime.current.pending = true;
    setBusy(true);
    setNotice(null);
    const write = jsonRequest(endpoint, init);
    writes.set(url, write);
    try {
      await write;
      if (!lifetime.current.active) return;
      setAssets([]);
      const rows = await jsonRequest<ReferenceAsset[]>(url);
      if (lifetime.current.active) setAssets(rows);
    } catch (error) {
      if (lifetime.current.active) setNotice(error instanceof Error ? error.message : "Reference request failed.");
    } finally {
      if (writes.get(url) === write) writes.delete(url);
      lifetime.current.pending = false;
      if (lifetime.current.active) setBusy(false);
    }
  }

  async function upload(file: File | null) {
    if (!file) return;
    const form = new FormData();
    form.append("ownerType", props.ownerType);
    form.append("ownerId", props.ownerId);
    form.append("file", file);
    await mutate("/api/random-rooms/references", { method: "POST", body: form });
  }

  function generateCandidates() {
    return mutate("/api/random-rooms/references/generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ characterId: props.ownerId, count: 3 }),
    });
  }

  function makePrimary(id: string) {
    return mutate(`/api/random-rooms/references/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ isPrimary: true }),
    });
  }

  function remove(id: string) {
    return mutate(`/api/random-rooms/references/${id}`, { method: "DELETE" });
  }

  return (
    <section className="rounded-lg border border-stone-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="font-black text-stone-950">{props.label} references</h4>
          <p className="mt-1 text-xs font-medium text-stone-500">Upload stable visual references. One image is marked primary for generation.</p>
        </div>
        <div className="flex flex-wrap gap-2">
        {props.ownerType === "character" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void generateCandidates()}
            title="Creates three AI reference candidates with the local image model. None is made primary."
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-stone-300 px-3 text-xs font-black disabled:opacity-40"
          >
            <Sparkles className="h-3.5 w-3.5" /> Generate 3 local candidates
          </button>
        ) : null}
        <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg bg-stone-950 px-3 text-xs font-black text-white">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
          Upload
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            disabled={busy}
            onChange={(event) => {
              void upload(event.target.files?.[0] || null);
              event.currentTarget.value = "";
            }}
          />
        </label>
        </div>
      </div>
      {notice ? <div className="mt-3 text-xs font-bold text-stone-600">{notice}</div> : null}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {assets.map((asset) => (
          <div key={asset.id} className="overflow-hidden rounded-lg border border-stone-200">
            <img src={`/api/media/${asset.id}`} alt="" className="aspect-square w-full object-cover" />
            <div className="flex items-center justify-between gap-2 p-2">
              <span className="text-[11px] font-black text-stone-600">
                {asset.isPrimary ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-3 w-3" /> Primary</span>
                ) : "Reference"}
              </span>
              <div className="flex gap-1">
                {!asset.isPrimary ? (
                  <button type="button" disabled={busy} onClick={() => void makePrimary(asset.id)} title="Make primary" className="rounded p-1.5 hover:bg-stone-100">
                    <Star className="h-3.5 w-3.5" />
                  </button>
                ) : null}
                <button type="button" disabled={busy} onClick={() => void remove(asset.id)} title="Remove" className="rounded p-1.5 text-rose-600 hover:bg-rose-50">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
      {!assets.length ? <div className="mt-4 rounded-lg border border-dashed border-stone-200 p-4 text-xs font-semibold text-stone-500">No reference images yet.</div> : null}
    </section>
  );
}

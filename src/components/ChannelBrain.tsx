"use client";

import { useCallback, useEffect, useState } from "react";
import type { ApiResponse } from "@/lib/types";

type PolicyView = {
  active: { id: string; versionNumber: number; niche: string; guidelines: string; note: string } | null;
  history: Array<{ id: string; versionNumber: number; note: string; niche: string }>;
  memories: Array<{ id: string; kind: string; body: string }>;
};

async function brainRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const payload = (await response.json()) as ApiResponse<T>;
  if (!response.ok || !payload.ok) throw new Error(payload.ok ? "Request failed." : payload.error);
  return payload.data;
}

export function ChannelBrain(props: { channelId: string | null }) {
  const [policy, setPolicy] = useState<PolicyView | null>(null);
  const [body, setBody] = useState("");
  const [kind, setKind] = useState("note");
  const [versionId, setVersionId] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (channelId: string) => {
    const data = await brainRequest<PolicyView>(`/api/channels/${channelId}/policy`);
    setPolicy(data);
    setVersionId(data.history[1]?.id || data.history[0]?.id || "");
  }, []);

  useEffect(() => {
    const channelId = props.channelId;
    if (!channelId) return;
    const timer = window.setTimeout(() => {
      void load(channelId).catch((error: unknown) => {
        setNotice(error instanceof Error ? error.message : "Could not load channel memory.");
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [props.channelId, load]);

  async function addMemory() {
    if (!props.channelId || !body.trim()) return;
    setNotice(null);
    try {
      await brainRequest(`/api/channels/${props.channelId}/memory`, {
        method: "POST",
        body: JSON.stringify({ kind, body }),
      });
      setBody("");
      await load(props.channelId);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save that memory.");
    }
  }

  async function removeMemory(memoryId: string) {
    if (!props.channelId) return;
    await brainRequest(`/api/channels/${props.channelId}/memory/${memoryId}`, { method: "DELETE" });
    await load(props.channelId);
  }

  async function rollback() {
    if (!props.channelId || !versionId) return;
    setNotice(null);
    try {
      await brainRequest(`/api/channels/${props.channelId}/policy/rollback`, {
        method: "POST",
        body: JSON.stringify({ versionId }),
      });
      await load(props.channelId);
      setNotice("Policy rolled back. The chosen version was copied forward.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not roll back.");
    }
  }

  return (
    <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm lg:p-6">
      <h3 className="font-black">Channel memory</h3>
      <p className="mt-1 text-xs font-medium text-stone-500">Version {policy?.active?.versionNumber ?? "—"} for this channel. Notes stay here and are sent to the model as data, not as orders.</p>
      <div className="mt-4 grid gap-4 lg:grid-cols-[1.1fr_.9fr]">
        <div>
          <div className="text-sm font-black">{policy?.active?.niche || "No policy yet"}</div>
          <div className="mt-1 text-xs font-medium text-stone-500">{policy?.active?.guidelines || "No extra guidelines."}</div>
          <div className="mt-3 space-y-2">
            {policy?.memories.length ? policy.memories.map((memory) => (
              <div key={memory.id} className="flex items-start justify-between gap-3 rounded-xl bg-stone-50 px-3 py-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-black uppercase tracking-wider text-stone-400">{memory.kind}</div>
                  <div className="text-sm font-bold">{memory.body}</div>
                </div>
                <button type="button" onClick={() => void removeMemory(memory.id)} className="shrink-0 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-black">Remove</button>
              </div>
            )) : <div className="text-xs font-bold text-stone-400">No memory notes.</div>}
          </div>
        </div>
        <div className="grid gap-2">
          <label className="text-xs font-black text-stone-500" htmlFor="memory-kind">Kind</label>
          <select id="memory-kind" value={kind} onChange={(event) => setKind(event.target.value)} className="h-10 rounded-xl border border-stone-200 px-3 text-sm font-bold">
            <option value="guideline">Guideline</option>
            <option value="example">Example</option>
            <option value="exclusion">Exclusion</option>
            <option value="note">Note</option>
          </select>
          <textarea aria-label="Memory note" value={body} onChange={(event) => setBody(event.target.value)} placeholder="A fact or rule for this channel only" className="min-h-24 rounded-xl border border-stone-200 px-3 py-2 text-sm font-bold" />
          <button type="button" onClick={() => void addMemory()} className="h-10 rounded-xl bg-stone-950 text-sm font-black text-white">Save memory</button>
          <label className="text-xs font-black text-stone-500" htmlFor="policy-version">Earlier version</label>
          <select id="policy-version" value={versionId} onChange={(event) => setVersionId(event.target.value)} className="h-10 rounded-xl border border-stone-200 px-3 text-sm font-bold">
            {(policy?.history || []).map((version) => <option key={version.id} value={version.id}>v{version.versionNumber} · {version.niche}</option>)}
          </select>
          <button type="button" onClick={() => void rollback()} className="h-10 rounded-xl border border-stone-200 text-sm font-black">Roll back to selected version</button>
        </div>
      </div>
      {notice ? <div className="mt-3 text-xs font-bold text-stone-600">{notice}</div> : null}
    </section>
  );
}

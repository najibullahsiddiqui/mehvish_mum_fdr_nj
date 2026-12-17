"use client";

import { useCallback, useEffect, useState } from "react";
import type { ApiResponse } from "@/lib/types";

type WorkflowRow = { id: string; kind: string; status: string };
type BudgetRow = { capMinor: number; reservedMinor: number };

async function workflowRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const payload = (await response.json()) as ApiResponse<T>;
  if (!response.ok || !payload.ok) throw new Error(payload.ok ? "Request failed." : payload.error);
  return payload.data;
}

export function ChannelWorkflows(props: { channelId: string | null }) {
  const [rows, setRows] = useState<WorkflowRow[]>([]);
  const [budget, setBudget] = useState<BudgetRow>({ capMinor: 0, reservedMinor: 0 });
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (channelId: string) => {
    const [nextRows, nextBudget] = await Promise.all([
      workflowRequest<WorkflowRow[]>(`/api/channels/${channelId}/workflows`),
      workflowRequest<BudgetRow>(`/api/channels/${channelId}/workflows/budget`),
    ]);
    setRows(nextRows);
    setBudget(nextBudget);
  }, []);

  useEffect(() => {
    const channelId = props.channelId;
    if (!channelId) return;
    const timer = window.setTimeout(() => {
      void load(channelId).catch((error: unknown) => {
        setNotice(error instanceof Error ? error.message : "Could not load workflows.");
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [props.channelId, load]);

  async function queue() {
    if (!props.channelId) return;
    setNotice(null);
    await workflowRequest(`/api/channels/${props.channelId}/workflows`, {
      method: "POST",
      body: JSON.stringify({ kind: "research" }),
    });
    await load(props.channelId);
  }

  async function act(row: WorkflowRow, action: "pause" | "resume") {
    if (!props.channelId) return;
    await workflowRequest(`/api/channels/${props.channelId}/workflows/${row.id}`, {
      method: "POST",
      body: JSON.stringify({ action }),
    });
    await load(props.channelId);
  }

  return (
    <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm lg:p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-black">Workflow queue</h3>
          <p className="mt-1 text-xs font-medium text-stone-500">A paused run stays put. Cap {budget.capMinor}, reserved {budget.reservedMinor}. The default budget cap is zero, so paid work cannot start.</p>
        </div>
        <button type="button" onClick={() => void queue()} className="h-10 rounded-xl bg-stone-950 px-4 text-sm font-black text-white">Queue research</button>
      </div>
      <div className="mt-4 space-y-2">
        {rows.length ? rows.map((row) => (
          <div key={row.id} className="flex items-center justify-between gap-3 rounded-xl bg-stone-50 px-3 py-2">
            <div className="text-sm font-black">{row.kind} · {row.status}</div>
            {row.status === "PAUSED" ? (
              <button type="button" onClick={() => void act(row, "resume")} className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-black">Resume</button>
            ) : row.status === "QUEUED" || row.status === "RUNNING" ? (
              <button type="button" onClick={() => void act(row, "pause")} className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-black">Pause</button>
            ) : null}
          </div>
        )) : <div className="text-xs font-bold text-stone-400">No workflow runs.</div>}
      </div>
      {notice ? <div className="mt-3 text-xs font-bold text-stone-600">{notice}</div> : null}
    </section>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import type { ApiResponse } from "@/lib/types";

type WorkflowRow = { id: string; kind: string; status: string; currentStep?: string | null; failureReason?: string | null; projectId?: string | null };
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

export function ChannelWorkflows(props: { channelId: string | null; projects?: Array<{ id: string; topic: string }> }) {
  const [rows, setRows] = useState<WorkflowRow[]>([]);
  const [budget, setBudget] = useState<BudgetRow>({ capMinor: 0, reservedMinor: 0 });
  const [notice, setNotice] = useState<string | null>(null);
  const [projectId, setProjectId] = useState(props.projects?.[0]?.id || "");
  const [mode, setMode] = useState<"autonomous" | "approval" | "manual">("autonomous");
  const [busy, setBusy] = useState(false);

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
    const poll = window.setInterval(() => {
      void load(channelId).catch(() => undefined);
    }, 4000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(poll);
    };
  }, [props.channelId, load]);

  async function queueProduce() {
    if (!props.channelId || !projectId) return;
    setBusy(true);
    setNotice(null);
    try {
      await workflowRequest(`/api/channels/${props.channelId}/workflows`, {
        method: "POST",
        body: JSON.stringify({ kind: "produce", projectId, mode }),
      });
      await load(props.channelId);
      setNotice("Produce workflow queued. The background worker continues even if this page is closed.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not queue the workflow.");
    } finally {
      setBusy(false);
    }
  }

  async function act(row: WorkflowRow, action: "pause" | "resume" | "cancel" | "retry") {
    if (!props.channelId) return;
    setBusy(true);
    try {
      await workflowRequest(`/api/channels/${props.channelId}/workflows/${row.id}`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      await load(props.channelId);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Workflow action failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm lg:p-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h3 className="font-black">Workflow queue</h3>
          <p className="mt-1 text-xs font-medium text-stone-500">Produce runs continue in the background worker. Cap {budget.capMinor}, reserved {budget.reservedMinor}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select value={projectId} onChange={(event) => setProjectId(event.target.value)} className="h-10 rounded-xl border border-stone-200 px-3 text-sm font-bold">
            <option value="">Select project</option>
            {(props.projects || []).map((project) => <option key={project.id} value={project.id}>{project.topic}</option>)}
          </select>
          <select value={mode} onChange={(event) => setMode(event.target.value as typeof mode)} className="h-10 rounded-xl border border-stone-200 px-3 text-sm font-bold">
            <option value="autonomous">Autonomous</option>
            <option value="approval">Stop for review</option>
            <option value="manual">Manual</option>
          </select>
          <button type="button" disabled={busy || !projectId} onClick={() => void queueProduce()} className="h-10 rounded-xl bg-stone-950 px-4 text-sm font-black text-white disabled:opacity-50">Queue produce</button>
        </div>
      </div>
      <div className="mt-4 space-y-2">
        {rows.length ? rows.map((row) => (
          <div key={row.id} className="flex items-center justify-between gap-3 rounded-xl bg-stone-50 px-3 py-2">
            <div>
              <div className="text-sm font-black">{row.kind} · {row.status}{row.currentStep ? ` · ${row.currentStep}` : ""}</div>
              {row.failureReason ? <div className="text-xs font-bold text-red-700">{row.failureReason}</div> : null}
            </div>
            <div className="flex gap-2">
              {row.status === "PAUSED" ? <button type="button" disabled={busy} onClick={() => void act(row, "resume")} className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-black">Resume</button> : null}
              {row.status === "QUEUED" || row.status === "RUNNING" ? <button type="button" disabled={busy} onClick={() => void act(row, "pause")} className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-black">Pause</button> : null}
              {row.status === "QUEUED" || row.status === "RUNNING" || row.status === "PAUSED" ? <button type="button" disabled={busy} onClick={() => void act(row, "cancel")} className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-black">Cancel</button> : null}
              {row.status === "FAILED" ? <button type="button" disabled={busy} onClick={() => void act(row, "retry")} className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-black">Retry</button> : null}
            </div>
          </div>
        )) : <div className="text-xs font-bold text-stone-400">No workflow runs.</div>}
      </div>
      {notice ? <div className="mt-3 text-xs font-bold text-stone-600">{notice}</div> : null}
    </section>
  );
}

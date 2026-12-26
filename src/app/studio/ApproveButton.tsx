"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function ApproveButton({ id }: { id: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "saving" | string>("idle");
  async function approve() {
    setState("saving");
    const response = await fetch("/api/studio", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    const body = (await response.json()) as { ok: boolean; error?: string };
    if (!body.ok) return setState(body.error ?? "Could not approve.");
    setState("idle");
    router.refresh();
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button onClick={approve} disabled={state === "saving"} className="rounded-xl bg-stone-950 px-4 py-2 text-sm font-black text-white disabled:opacity-50">
        {state === "saving" ? "Saving…" : "I watched it, approve"}
      </button>
      {state !== "idle" && state !== "saving" && <span className="text-sm font-bold text-red-700">{state}</span>}
    </div>
  );
}

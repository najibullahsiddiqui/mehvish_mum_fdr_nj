"use client";

import { useState } from "react";
import type { ApiResponse, SocialAccount } from "@/lib/types";

const platforms = [
  { id: "instagram" as const, name: "Instagram" },
  { id: "youtube" as const, name: "YouTube" },
];

async function accountRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const payload = (await response.json()) as ApiResponse<T>;
  if (!response.ok || !payload.ok) throw new Error(payload.ok ? "Request failed." : payload.error);
  return payload.data;
}

export function ChannelAccounts(props: {
  channelId: string | null;
  accounts: SocialAccount[];
  onRefresh: () => Promise<void>;
}) {
  const [labels, setLabels] = useState<Record<string, string>>({ instagram: "", youtube: "" });
  const [handles, setHandles] = useState<Record<string, string>>({ instagram: "", youtube: "" });
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function connect(platform: "instagram" | "youtube") {
    if (!props.channelId) return;
    const label = labels[platform]?.trim();
    if (!label) {
      setNotice("Add a name for this account first.");
      return;
    }
    setBusy(platform);
    setNotice(null);
    try {
      await accountRequest(`/api/channels/${props.channelId}/accounts`, {
        method: "POST",
        body: JSON.stringify({
          platform,
          label,
          externalAccountId: handles[platform]?.trim() || undefined,
        }),
      });
      await props.onRefresh();
      setNotice(`${platform === "youtube" ? "YouTube" : "Instagram"} connected as a label. No password was stored.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not connect that account.");
    } finally {
      setBusy(null);
    }
  }

  async function disconnect(account: SocialAccount) {
    if (!props.channelId) return;
    setBusy(account.id);
    setNotice(null);
    try {
      await accountRequest(`/api/channels/${props.channelId}/accounts/${account.id}`, { method: "DELETE" });
      await props.onRefresh();
      setNotice("Account removed from this channel.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not remove that account.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm lg:p-6">
      <h3 className="font-black">Platform accounts</h3>
      <p className="mt-1 text-xs font-medium text-stone-500">A name for Instagram or YouTube on this channel. Nothing here stores a password or token.</p>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {platforms.map((platform) => {
          const rows = props.accounts.filter((account) => account.platform === platform.id && account.status === "connected");
          return (
            <div key={platform.id} className="rounded-2xl border border-stone-100 p-4">
              <div className="text-sm font-black">{platform.name}</div>
              <div className="mt-3 space-y-2">
                {rows.length ? rows.map((account) => (
                  <div key={account.id} className="flex items-center justify-between gap-3 rounded-xl bg-stone-50 px-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-black">{account.label}</div>
                      <div className="truncate text-xs font-bold text-stone-500">{account.externalAccountId || "No public id"}</div>
                    </div>
                    <button type="button" disabled={busy === account.id} onClick={() => void disconnect(account)} className="shrink-0 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-black">Remove</button>
                  </div>
                )) : <div className="text-xs font-bold text-stone-400">None connected.</div>}
              </div>
              <div className="mt-3 grid gap-2">
                <input aria-label={`${platform.name} account name`} value={labels[platform.id]} onChange={(event) => setLabels({ ...labels, [platform.id]: event.target.value })} placeholder="Account name" className="h-10 rounded-xl border border-stone-200 px-3 text-sm font-bold" />
                <input aria-label={`${platform.name} public id`} value={handles[platform.id]} onChange={(event) => setHandles({ ...handles, [platform.id]: event.target.value })} placeholder="Public id, optional" className="h-10 rounded-xl border border-stone-200 px-3 text-sm font-bold" />
                <button type="button" disabled={!props.channelId || busy === platform.id} onClick={() => void connect(platform.id)} className="h-10 rounded-xl bg-stone-950 text-sm font-black text-white disabled:opacity-50">Connect {platform.name}</button>
              </div>
            </div>
          );
        })}
      </div>
      {notice ? <div className="mt-3 text-xs font-bold text-stone-600">{notice}</div> : null}
    </section>
  );
}

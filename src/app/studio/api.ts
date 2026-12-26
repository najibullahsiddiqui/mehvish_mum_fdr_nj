export async function call<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = (await response.json()) as { ok: boolean; data: T; error?: string; details?: { fieldErrors?: Record<string, string[]> } };
  if (!result.ok) throw new Error([result.error, ...Object.values(result.details?.fieldErrors ?? {}).flat()].join(" "));
  return result.data;
}

export const fileUrl = (path: string, download = false) => `/api/library/file?path=${encodeURIComponent(path)}${download ? "&download=1" : ""}`;
export const card = "rounded-3xl border border-stone-200 bg-white p-5 shadow-sm";
export const field = "w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm";
export const primary = "rounded-full bg-stone-900 px-5 py-2 text-sm font-black text-white disabled:opacity-40";
export const secondary = "rounded-full border border-stone-300 bg-white px-4 py-1.5 text-xs font-black disabled:opacity-40";

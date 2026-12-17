import { collectManualSources, type ManualSourceInput, type SourceItem } from "@/lib/discovery/sources";
import { prisma } from "@/lib/prisma";

export async function historySources(channelId: string): Promise<SourceItem[]> {
  const ideas = await prisma.idea.findMany({
    where: { channelId },
    orderBy: { updatedAt: "desc" },
    take: 20,
  });
  const items: ManualSourceInput[] = ideas.map((idea) => ({
    title: idea.idea,
    text: idea.notes || idea.idea,
    fetchedAt: idea.updatedAt.toISOString(),
    rights: "allowed",
  }));
  return collectManualSources(items);
}

function decodeXml(value: string) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .trim();
}

export function parseRssItems(xml: string, fetchedAt: string): ManualSourceInput[] {
  const blocks = xml.match(/<item[\s\S]*?<\/item>/gi) ?? [];
  return blocks.slice(0, 20).map((block) => {
    const title = decodeXml(block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "Untitled feed item");
    const link = decodeXml(block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] ?? "");
    const text = decodeXml(block.match(/<description[^>]*>([\s\S]*?)<\/description>/i)?.[1] ?? title);
    return {
      url: link || null,
      title,
      text,
      fetchedAt,
      rights: "unknown" as const,
    };
  });
}

export async function fetchConfiguredRss(allowlist: readonly string[] | undefined): Promise<SourceItem[]> {
  if (process.env.DISCOVERY_NETWORK !== "true") return [];
  const urls = (process.env.DISCOVERY_RSS_URLS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (urls.length === 0) return [];

  const fetchedAt = new Date().toISOString();
  const items: ManualSourceInput[] = [];
  for (const url of urls) {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const loopback = host === "127.0.0.1" || host === "localhost";
    const allowed = loopback || (allowlist ?? []).map((value) => value.toLowerCase()).includes(host);
    if (!allowed) continue;
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) continue;
    items.push(...parseRssItems(await response.text(), fetchedAt));
  }
  return collectManualSources(items, [...(allowlist ?? []), "127.0.0.1", "localhost"]);
}

export type WikipediaPageviewSignal = {
  source: "wikipedia-pageviews";
  entity: string;
  metric: "pageviews";
  value: number;
  window: string;
  fetchedAt: string;
  termsNote: string;
};

function isoDay(date: Date) {
  return date.toISOString().slice(0, 10).replace(/-/g, "");
}

function wikipediaSearchQueries(topic: string): string[] {
  const cleaned = topic.replace(/[^a-zA-Z0-9\s-]/g, " ").trim();
  if (!cleaned) return [];
  const queries = [cleaned];
  const withoutLead = cleaned.replace(/^(why|how|what|when|where)\s+/i, "").trim();
  if (withoutLead) queries.push(withoutLead);
  const contentWords = cleaned
    .split(/\s+/)
    .filter((word) => !/^(why|how|what|when|where|the|a|an|do|does|did|are|is|humans?|people)$/i.test(word));
  if (contentWords.length) queries.push(contentWords.join(" "));
  if (contentWords.length) queries.push(contentWords[contentWords.length - 1]);
  return [...new Set(queries.filter(Boolean))];
}

async function resolveWikipediaTitle(topic: string): Promise<string | null> {
  const queries = wikipediaSearchQueries(topic);
  if (!queries.length) return null;
  for (const query of queries) {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=opensearch&limit=1&namespace=0&format=json&search=${encodeURIComponent(query)}`;
    try {
      const response = await fetch(searchUrl, {
        headers: { "User-Agent": "CreatorPilotLocal/2.0 (private local studio; pageviews only)" },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) continue;
      const payload = (await response.json()) as [string, string[]];
      const hit = payload[1]?.[0];
      if (hit) return hit.replace(/\s+/g, "_");
    } catch {
      // Try the next narrower query.
    }
  }
  return queries[0].split(/\s+/).slice(0, 6).join("_") || null;
}

export async function fetchWikipediaPageviews(topic: string): Promise<WikipediaPageviewSignal | null> {
  const title = await resolveWikipediaTitle(topic);
  if (!title) return null;
  const end = new Date();
  const start = new Date(end.getTime() - 14 * 24 * 60 * 60 * 1000);
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(title)}/daily/${isoDay(start)}/${isoDay(end)}`;
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "CreatorPilotLocal/2.0 (private local studio; pageviews only)" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { items?: Array<{ views?: number }> };
    const views = (payload.items || []).reduce((sum, item) => sum + (item.views || 0), 0);
    if (!views) return null;
    return {
      source: "wikipedia-pageviews",
      entity: title,
      metric: "pageviews",
      value: views,
      window: "14d",
      fetchedAt: new Date().toISOString(),
      termsNote: "Wikimedia REST pageviews. Proxy for public interest, not a YouTube trend score.",
    };
  } catch {
    return null;
  }
}

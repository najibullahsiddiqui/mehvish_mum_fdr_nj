/**
 * Research from Wikipedia, a free public source: article search, plain text by section, and real page
 * views for interest. Nothing is invented; when nothing is found the run stops and says so.
 */
import { speakable } from "@/lib/studio/ground";
import { words } from "@/lib/creative/script-check";

const AGENT = "CreatorPilot/2.0 (local content studio)";
const API = "https://en.wikipedia.org/w/api.php";
const LICENSE = "CC BY-SA 4.0";
const SKIP_SECTIONS = /^(see also|references|notes|footnotes|citations|bibliography|further reading|external links|sources|gallery|in popular culture)/i;

async function getJson(url: string) {
  const response = await fetch(url, { headers: { "user-agent": AGENT }, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Research request failed (${response.status}).`);
  return response.json() as Promise<unknown>;
}

const articleUrl = (title: string) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;

export async function searchArticles(query: string, limit = 6) {
  const data = (await getJson(`${API}?action=query&list=search&format=json&srlimit=${limit}&srsearch=${encodeURIComponent(query)}`)) as { query?: { search?: Array<{ title: string; snippet: string; wordcount: number }> } };
  return (data.query?.search ?? [])
    .filter((item) => !/\(disambiguation\)|^List of/i.test(item.title))
    .map((item) => ({ title: item.title, words: item.wordcount, summary: item.snippet.replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&#039;/g, "'") }));
}

const day = (date: Date) => date.toISOString().slice(0, 10).replace(/-/g, "");

/** Readers in the last 30 days. null when the service has no figure; never guessed. */
export async function pageViews(title: string) {
  const end = new Date(Date.now() - 2 * 86_400_000);
  const start = new Date(end.getTime() - 29 * 86_400_000);
  try {
    const data = (await getJson(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(title.replace(/ /g, "_"))}/daily/${day(start)}/${day(end)}`)) as { items?: Array<{ views: number }> };
    return data.items?.reduce((sum, item) => sum + item.views, 0) ?? null;
  } catch {
    return null;
  }
}

/** Candidate topics for a subject, ordered by how many people read about them last month. */
export async function discoverTopics(subject: string) {
  const found = await searchArticles(subject, 8);
  const rated = await Promise.all(found.map(async (item) => ({ ...item, url: articleUrl(item.title), views30d: await pageViews(item.title) })));
  return rated.sort((a, b) => (b.views30d ?? 0) - (a.views30d ?? 0));
}

export type Section = { heading: string; sentences: string[] };

export function splitSentences(text: string) {
  return text
    .split(/(?<=[.!?]["”]?)\s+(?=[A-Z0-9"“])/)
    // "c." and "e.g." split a sentence in two; join a fragment back to what follows.
    .reduce<string[]>((list, part) => {
      const last = list[list.length - 1];
      if (last && /\b(c|ca|e\.g|i\.e|St|Mr|Dr|vs|approx|ft|lit)\.$/.test(last)) list[list.length - 1] = `${last} ${part}`;
      else list.push(part);
      return list;
    }, []);
}

/** Article plain text into sections of sentences that can be read aloud. */
export function parseSections(extract: string): Section[] {
  const sections: Section[] = [{ heading: "Introduction", sentences: [] }];
  let skipping = false;
  for (const line of extract.split("\n")) {
    const heading = /^(={2,})\s*(.*?)\s*\1$/.exec(line.trim());
    if (heading) {
      if (heading[1] === "==") skipping = SKIP_SECTIONS.test(heading[2]!);
      if (!skipping) sections.push({ heading: heading[2]!, sentences: [] });
      continue;
    }
    if (skipping) continue;
    for (const raw of splitSentences(line.trim())) {
      const sentence = speakable(raw);
      const count = words(sentence).length;
      if (count >= 9 && count <= 38 && /[.!?]["”]?$/.test(sentence) && !/[={}\\|]|https?:/.test(sentence)) sections[sections.length - 1]!.sentences.push(sentence);
    }
  }
  return sections.filter((section) => section.sentences.length);
}

export async function fetchArticle(topic: string) {
  const found = await searchArticles(topic, 5);
  if (!found.length) throw new Error(`No Wikipedia article was found for "${topic}". Use Discover topics and pick one.`);
  const exact = found.find((item) => item.title.toLowerCase() === topic.toLowerCase());
  const title = (exact ?? found[0]!).title;
  const data = (await getJson(`${API}?action=query&prop=extracts&explaintext=1&redirects=1&format=json&titles=${encodeURIComponent(title)}`)) as { query?: { pages?: Record<string, { extract?: string; title: string }> } };
  const page = Object.values(data.query?.pages ?? {})[0];
  if (!page?.extract) throw new Error(`Wikipedia returned no text for "${title}".`);
  const sections = parseSections(page.extract);
  if (!sections.length) throw new Error(`The article "${page.title}" has too little text to make a video.`);
  return {
    title: page.title,
    url: articleUrl(page.title),
    license: LICENSE,
    fetchedAt: new Date().toISOString(),
    views30d: await pageViews(page.title),
    sections,
    related: found.filter((item) => item.title !== page.title).map((item) => item.title),
  };
}

export type Article = Awaited<ReturnType<typeof fetchArticle>>;

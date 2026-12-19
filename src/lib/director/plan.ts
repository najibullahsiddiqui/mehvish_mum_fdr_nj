import { prisma } from "@/lib/prisma";
import { resolveTemplate } from "@/lib/script/beats";
import { scoreOpportunity } from "@/lib/scoring/opportunity";
import { buildEvidenceDimensions } from "@/lib/scoring/build-dimensions";
import { readStudioReadiness } from "@/lib/ai/studio-readiness";
import { fetchWikipediaPageviews } from "@/lib/research/wikipedia";
import { buildHookTitleThumbnailVariants } from "@/lib/script/variants";
import { checkTopicOriginality } from "@/lib/brain/originality";
import { listPremiumAdapters } from "@/lib/premium/adapters";
import { topicFromDirectorPrompt } from "@/lib/director/topic";

export type DirectorMode = "manual" | "approval" | "autonomous";

export type ProductionPlan = {
  prompt: string;
  format: "short" | "long";
  durationSec: number;
  language: string;
  tone: string;
  templateId: string;
  opportunity: ReturnType<typeof scoreOpportunity> & { dimensions: ReturnType<typeof buildEvidenceDimensions> };
  hooks: string[];
  titles: string[];
  thumbnailTexts: string[];
  beats: Array<{ name: string; targetSec: number; purpose: string }>;
  assetPlan: { stockClips: number; motionCards: number; paidGenerations: number };
  voice: string;
  editTemplate: string;
  estimatedMinutes: [number, number];
  estimatedCostInr: number;
  gates: string[];
  mode: DirectorMode;
  llmLabel: "genuine" | "mock";
  blockers: string[];
  originality: { decision: string; message: string };
  premium: ReturnType<typeof listPremiumAdapters>;
  viralityClaim: false;
};

function detectFormat(prompt: string) {
  if (/\b(long|documentary|8\s*min|10\s*min)\b/i.test(prompt)) return "long" as const;
  return "short" as const;
}

function durationFromPrompt(prompt: string, format: "short" | "long") {
  const match = prompt.match(/(\d+)\s*[- ]?\s*second|\b(\d+)s\b/i);
  if (match) return Number(match[1] || match[2]);
  return format === "long" ? 300 : 45;
}

export async function buildCreativeDirectorPlan(
  prompt: string,
  mode: DirectorMode = "approval",
  channelId?: string,
): Promise<ProductionPlan> {
  const readiness = await readStudioReadiness();
  const format = detectFormat(prompt);
  const durationSec = durationFromPrompt(prompt, format);
  const template = resolveTemplate(format === "long" ? "documentary-long" : /\bemotional|story/i.test(prompt) ? "story-short" : "educational-short");
  const topic = topicFromDirectorPrompt(prompt);
  const wiki = await fetchWikipediaPageviews(topic);
  if (channelId && wiki) {
    await prisma.trendSignal.create({
      data: {
        channelId,
        source: wiki.source,
        entity: wiki.entity,
        metric: wiki.metric,
        value: wiki.value,
        window: wiki.window,
        fetchedAt: new Date(wiki.fetchedAt),
        termsNote: wiki.termsNote,
      },
    });
  }
  const historyCount = channelId
    ? await prisma.videoProject.count({ where: { channelId } })
    : 0;
  const similarTopicCount = channelId
    ? await prisma.topicLedgerEntry.count({ where: { channelId, topic: { contains: topic.slice(0, 24), mode: "insensitive" } } })
    : 0;
  const dimensions = buildEvidenceDimensions({
    pageviews: wiki?.value ?? null,
    historyCount,
    similarTopicCount,
    productionFeasible: readiness.services.windowsSpeech,
    sourceCount: wiki ? 1 : 0,
    judged: {
      hook_strength: 62,
      novelty: similarTopicCount > 0 ? 48 : 66,
      shareability: 55,
      emotional_impact: /\bemotional|story/i.test(prompt) ? 70 : 52,
    },
  });
  const scored = scoreOpportunity(dimensions);
  const variants = buildHookTitleThumbnailVariants({ topic, hook: topic });
  const originality = channelId
    ? await checkTopicOriginality({ channelId, topic, templateId: template.id, record: false })
    : { decision: "allow", message: "No channel selected." };
  if (channelId) {
    await prisma.opportunity.create({
      data: {
        channelId,
        title: topic,
        coveragePercent: scored.coveragePercent,
        score: scored.score,
        status: scored.status,
        dimensions,
      },
    });
  }
  const llmLabel = readiness.services.genuineLlm ? "genuine" : "mock";
  return {
    prompt,
    format,
    durationSec,
    language: /\bhindi\b/i.test(prompt) ? "hi" : "en",
    tone: /\bcurious\b/i.test(prompt) ? "curious" : /\bemotional\b/i.test(prompt) ? "emotional" : "clear",
    templateId: template.id,
    opportunity: { ...scored, dimensions },
    hooks: variants.hooks,
    titles: variants.titles,
    thumbnailTexts: variants.thumbnailTexts,
    beats: template.beats,
    assetPlan: { stockClips: 0, motionCards: 4, paidGenerations: 0 },
    voice: readiness.services.kokoro ? "kokoro" : "windows-speech",
    editTemplate: format === "long" ? "documentary-long" : template.id === "story-short" ? "story-short" : "explainer-short",
    estimatedMinutes: format === "long" ? [40, 120] : [8, 25],
    estimatedCostInr: 0,
    gates: mode === "autonomous" ? ["rights", "paid_spend"] : ["hook", "script", "final_review", "rights"],
    mode,
    llmLabel,
    blockers: readiness.blockers,
    originality: { decision: originality.decision, message: originality.message },
    premium: listPremiumAdapters(),
    viralityClaim: false,
  };
}

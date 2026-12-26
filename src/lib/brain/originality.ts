import { prisma } from "@/lib/prisma";
import {
  bagOfWordsVector,
  cosineEmbedding,
  cosineSimilarity,
  embedText,
} from "@/lib/brain/embeddings";

export type OriginalityDecision = "allow" | "warn" | "block";

export function classifySimilarity(cosine: number): OriginalityDecision {
  if (cosine > 0.93) return "block";
  if (cosine > 0.88) return "warn";
  return "allow";
}

export async function checkTopicOriginality(input: {
  channelId: string;
  topic: string;
  hookPattern?: string | null;
  templateId?: string | null;
  overrideReason?: string | null;
  record?: boolean;
}) {
  const ledger = await prisma.topicLedgerEntry.findMany({
    where: { channelId: input.channelId },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const scripts = await prisma.scriptVersion.findMany({
    where: { project: { channelId: input.channelId } },
    select: { hook: true, body: true, templateId: true, hookPatternId: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const vector = bagOfWordsVector(input.topic);
  const embedding = await embedText(input.topic);
  const useDense = embedding.length >= 128;
  let maxCosine = 0;
  let matchedTopic: string | null = null;
  for (const row of ledger) {
    const lexical = cosineSimilarity(vector, bagOfWordsVector(row.topic));
    const dense =
      useDense && row.embedding.length >= 128
        ? cosineEmbedding(embedding, row.embedding)
        : 0;
    const cosine = Math.max(lexical, dense);
    if (cosine > maxCosine) {
      maxCosine = cosine;
      matchedTopic = row.topic;
    }
  }
  for (const script of scripts) {
    const cosine = cosineSimilarity(
      vector,
      bagOfWordsVector(`${script.hook}\n${script.body}`),
    );
    if (cosine > maxCosine) {
      maxCosine = cosine;
      matchedTopic = script.hook;
    }
  }
  const decision = classifySimilarity(maxCosine);
  const recent = ledger[0];
  const consecutiveTemplate =
    recent &&
    input.templateId &&
    recent.templateId === input.templateId &&
    recent.hookPattern &&
    input.hookPattern &&
    recent.hookPattern === input.hookPattern;

  if (decision === "block" && !input.overrideReason) {
    await prisma.topicLedgerEntry.create({
      data: {
        channelId: input.channelId,
        topic: input.topic,
        hookPattern: input.hookPattern,
        templateId: input.templateId,
        blockedReason: `Similarity ${maxCosine.toFixed(3)} to prior work.`,
        embedding,
      },
    });
    return {
      decision: "block" as const,
      maxCosine,
      matchedTopic,
      consecutiveTemplate: Boolean(consecutiveTemplate),
      message:
        "Near-duplicate topic blocked. Record an owner override to proceed.",
    };
  }

  await prisma.topicLedgerEntry.create({
    data: {
      channelId: input.channelId,
      topic: input.topic,
      hookPattern: input.hookPattern,
      templateId: input.templateId,
      embedding,
      blockedReason: input.overrideReason || null,
    },
  });

  return {
    decision,
    maxCosine,
    matchedTopic,
    consecutiveTemplate: Boolean(consecutiveTemplate),
    message:
      decision === "warn"
        ? "Similar prior topic detected. Consider a different hook or template."
        : consecutiveTemplate
          ? "Same hook pattern and template as the previous video."
          : "Originality check passed.",
  };
}

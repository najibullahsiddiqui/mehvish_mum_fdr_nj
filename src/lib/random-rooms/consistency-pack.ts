import { prisma } from "@/lib/prisma";

export type ConsistencyCheck = {
  characterCode: string;
  referenceSheetCount: number;
  hasSeed: boolean;
  hasVoiceProfile: boolean;
  warnings: string[];
};

export async function auditEpisodeConsistency(episodeId: string) {
  const episode = await prisma.episode.findUnique({
    where: { id: episodeId },
    include: {
      characterAssignments: { include: { character: true } },
      scenes: { include: { shots: true, dialogueLines: true } },
    },
  });
  if (!episode) throw new Error("Episode not found.");
  const checks: ConsistencyCheck[] = [];
  for (const assignment of episode.characterAssignments) {
    const character = assignment.character;
    const assets = await prisma.mediaAsset.findMany({
      where: { characterId: character.id, assetType: { in: ["reference_sheet", "character_reference", "keyframe"] } },
    });
    const voice = character.voiceProfile as { provider?: string; voiceId?: string } | null;
    const warnings: string[] = [];
    if (assets.filter((a) => a.assetType === "reference_sheet").length < 1) {
      warnings.push("Missing reference sheet asset (front/¾/profile/expressions).");
    }
    const profile = character.voiceProfile as { seed?: number; provider?: string; voiceId?: string } | null;
    const seed = profile?.seed;
    if (!seed) warnings.push("No locked generation seed recorded on character.");
    if (character.code && !character.visualDescription) warnings.push("Visual description is empty.");
    if (!voice?.provider || !voice.voiceId) warnings.push("Voice profile is not fully typed.");
    checks.push({
      characterCode: character.code,
      referenceSheetCount: assets.filter((a) => a.assetType === "reference_sheet").length,
      hasSeed: Boolean(seed),
      hasVoiceProfile: Boolean(voice?.provider && voice?.voiceId),
      warnings,
    });
  }
  return { episodeCode: episode.code, checks };
}
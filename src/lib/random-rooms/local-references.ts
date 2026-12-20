import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { HttpError } from "@/lib/api";
import { cleanPromptText, generateLocalImage, localImageHealth, stableSeed } from "@/lib/image/local-image";
import { safeMediaSegment, seriesMediaDirectory } from "@/lib/media/storage";
import { prisma } from "@/lib/prisma";
import { assertResourcesForHeavyJob } from "@/lib/runtime/resource-manager";

/** Plain light background so the composite step can cut the character out by its border colour. */
export const REFERENCE_BACKGROUND = "plain flat light gray studio background, empty background";

export function characterSheetPrompt(character: {
  name: string;
  characterType: string;
  visualDescription: string;
  signatureTraits: string[];
}) {
  return [
    `full body character design of ${character.name}, a ${character.characterType}`,
    character.visualDescription,
    ...character.signatureTraits,
    "standing, facing the viewer, whole body visible, centered, single character",
    "stylized 3d animated sitcom character, soft studio lighting, clean silhouette",
    REFERENCE_BACKGROUND,
    "no text, no watermark, no other characters",
  ]
    .map((part) => cleanPromptText(part))
    .filter(Boolean)
    .join(", ")
    .slice(0, 700);
}

/**
 * Generates reference sheet candidates for a character. They are stored as READY, non-primary
 * CHARACTER_REFERENCE assets. Choosing the canonical look (Make primary) stays an owner decision.
 */
export async function generateCharacterReferenceCandidates(characterId: string, count = 3) {
  const character = await prisma.character.findUnique({ where: { id: characterId }, include: { series: true } });
  if (!character) throw new HttpError("Character not found.", 404);
  const health = await localImageHealth();
  if (!health.available) throw new HttpError(`Local image generation is not available: ${health.reason}`, 422);
  await assertResourcesForHeavyJob("image");

  const existing = await prisma.mediaAsset.count({ where: { characterId, assetType: "CHARACTER_REFERENCE" } });
  const prompt = characterSheetPrompt(character);
  const directory = seriesMediaDirectory(character.series.slug, path.join("references", safeMediaSegment(character.code.toLowerCase())));
  await mkdir(directory, { recursive: true });
  const created = [];
  for (let index = 0; index < Math.max(1, Math.min(6, count)); index += 1) {
    const ordinal = existing + index + 1;
    const seed = stableSeed(`${character.id}:reference:${ordinal}`);
    const localPath = path.join(directory, `${safeMediaSegment(`${character.code}-candidate-${ordinal}`)}.png`);
    const image = await generateLocalImage({ prompt, width: 512, height: 896, seed, outputPath: localPath });
    const checksum = createHash("sha256").update(await readFile(localPath)).digest("hex");
    created.push(await prisma.mediaAsset.create({
      data: {
        seriesId: character.seriesId,
        characterId: character.id,
        assetType: "CHARACTER_REFERENCE",
        status: "READY",
        isPrimary: false,
        provider: "openvino-local",
        model: image.model,
        localPath,
        mimeType: "image/png",
        width: 512,
        height: 896,
        checksum,
        metadata: {
          rights: "ai-generated",
          candidate: true,
          ordinal,
          license: image.license,
          device: image.device,
          seed: image.seed,
          steps: image.steps,
          prompt: image.prompt,
          note: "Reference candidate. Mark one primary to fix this character's look.",
        },
      },
    }));
  }
  return created;
}

export type CharacterReference = {
  characterId: string;
  assetId: string;
  localPath: string;
  /** primary: the owner's chosen look. candidate: first unreviewed local candidate. */
  status: "primary" | "candidate";
};

/** The owner's primary reference when one exists, otherwise the first local candidate (stable across shots), labeled as such. */
export async function referenceForCharacter(characterId: string): Promise<CharacterReference | null> {
  const primary = await prisma.mediaAsset.findFirst({
    where: { characterId, assetType: "CHARACTER_REFERENCE", isPrimary: true, status: { in: ["READY", "APPROVED"] }, localPath: { not: null } },
    orderBy: { createdAt: "desc" },
  });
  if (primary?.localPath) return { characterId, assetId: primary.id, localPath: primary.localPath, status: "primary" };
  const candidate = await prisma.mediaAsset.findFirst({
    where: { characterId, assetType: "CHARACTER_REFERENCE", provider: "openvino-local", status: { in: ["READY", "APPROVED"] }, localPath: { not: null } },
    orderBy: [{ createdAt: "asc" }],
  });
  if (candidate?.localPath) return { characterId, assetId: candidate.id, localPath: candidate.localPath, status: "candidate" };
  return null;
}

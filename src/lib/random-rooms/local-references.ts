import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { HttpError } from "@/lib/api";
import { analyzeImage } from "@/lib/creative/image-qc";
import { cleanPromptText, generateLocalImage, localImageHealth, stableSeed } from "@/lib/image/local-image";
import { safeMediaSegment, seriesMediaDirectory } from "@/lib/media/storage";
import { prisma } from "@/lib/prisma";
import { assertResourcesForHeavyJob } from "@/lib/runtime/resource-manager";

/** Plain light background so the composite step can cut the character out by its border colour. */
export const REFERENCE_BACKGROUND = "plain flat light gray studio background, empty background";

type SheetCharacter = { name: string; characterType: string; visualDescription: string; signatureTraits: string[] };

/**
 * Body shape words taken from the character's own description. LCM Dreamshaper turns "a robot" into a
 * tall humanoid unless the proportions are spelled out (session 2 and 3 candidates), and the model
 * ignores negations, so the shape is described positively.
 */
export function silhouetteWords(character: SheetCharacter) {
  const text = `${character.characterType} ${character.visualDescription} ${character.signatureTraits.join(" ")}`.toLowerCase();
  if (/non-robot|hologram|digital (entity|personality)|\bai (assistant|personality)/.test(text)) {
    // A round creature, not a body: "glowing body" and "silhouette" drew adult humanoid figures (2026-12-20).
    return { kind: "a tiny floating holographic orb creature", shape: "round glowing ball of light with big round cartoon eyes and a wispy comet tail, cute mascot creature the size of a cat, tiny pixel sparkles" };
  }
  if (/compact|rounded|round|small|chubby|stubby/.test(text)) {
    return { kind: `a small round toy ${character.characterType.split(/[\s/]/)[0]}`, shape: "chibi proportions, small round chubby body, oversized round head, short stubby arms and legs, cute toy mascot figure, about two heads tall" };
  }
  return { kind: `a ${character.characterType}`, shape: "" };
}

/** What CLIP should see in a good candidate, and the drift it should not look like. */
export function lookLabels(character: SheetCharacter) {
  const { kind } = silhouetteWords(character);
  const drift = /orb creature/.test(kind) ? "a glowing humanoid figure with a human body" : "a tall humanoid robot with long arms and legs";
  return { wanted: `${kind}, ${character.signatureTraits.slice(0, 3).join(", ")}`, drift };
}

/** "non-robot silhouette" reads as "robot" to the text encoder: drop negated words, keep the rest. */
export function positiveDescription(text: string) {
  return text.replace(/\b(non|not a|not an|no)[- ]([a-z]+)\b\s*/gi, "").replace(/\s+/g, " ").trim();
}

export function characterSheetPrompt(character: SheetCharacter) {
  const silhouette = silhouetteWords(character);
  return [
    // The image model reads only about 77 tokens: the single-figure instruction must come first.
    `one single ${silhouette.kind.replace(/^an? /, "")} alone in the center`,
    silhouette.shape,
    positiveDescription(character.visualDescription),
    ...character.signatureTraits.map(positiveDescription),
    "facing the viewer, whole figure visible",
    "stylized 3d animated sitcom character, soft studio lighting, clean silhouette",
    REFERENCE_BACKGROUND,
    "one character alone, plain backdrop",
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
    // 512x640: a less tall frame keeps compact characters compact.
    const image = await generateLocalImage({ prompt, width: 512, height: 640, seed, outputPath: localPath });
    const checksum = createHash("sha256").update(await readFile(localPath)).digest("hex");
    // Evidence for the owner's pick, not a pick: how much the picture looks like the brief versus the usual drift.
    const labels = lookLabels(character);
    const look = await analyzeImage({ imagePath: localPath, labels: [labels.wanted, labels.drift] }).catch(() => null);
    const wanted = look?.clip?.labels?.[labels.wanted] ?? null;
    const drift = look?.clip?.labels?.[labels.drift] ?? null;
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
        height: 640,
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
          lookMatch: wanted !== null && drift !== null ? { brief: labels.wanted, briefSimilarity: wanted, driftSimilarity: drift, margin: Math.round((wanted - drift) * 1000) / 1000 } : null,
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

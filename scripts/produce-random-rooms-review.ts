/**
 * Produces a Random Rooms episode review draft from local models, for the owner to judge.
 *
 *   npx tsx scripts/produce-random-rooms-review.ts <episodeCode> [--skip-generation]
 *
 * 1. Makes three reference candidates for each speaking character that has no reference yet.
 * 2. Makes a reference-guided keyframe for every shot (READY, never approved).
 * 3. Re-voices every line with the character's voice or default casting (READY).
 * 4. Cuts a keyframe animatic from the newest keyframes and voices with the live EDL engine:
 *    camera moves, scene transitions, music bed, measured captions, and a REVIEW DRAFT watermark.
 *
 * Nothing is approved, made primary, or published. The animatic is written to the episode's review
 * folder and creates no VIDEO_CLIP or FINAL_VIDEO asset, so it can never enter the release flow.
 */
import "../src/lib/env/load-local-env";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "../src/lib/prisma";
import { episodeMediaDirectory } from "../src/lib/media/storage";
import { generateCharacterReferenceCandidates, referenceForCharacter } from "../src/lib/random-rooms/local-references";
import { shotCharacterIds, submitShotImageJob, synthesizeDialogueVoice } from "../src/lib/random-rooms/production-service";
import { unloadLocalImageModel } from "../src/lib/image/local-image";
import { buildStoryEdl, type StorySceneInput } from "../src/lib/edit/story";
import { executeEdl } from "../src/lib/edit/live";
import { alignWordsToAudio } from "../src/lib/captions/align";
import { buildAssKaraokeWithStats, chunkCaptionLines } from "../src/lib/captions/ass";
import { captionLimitsForFormat } from "../src/lib/voice/pacing";
import { resolveFfmpegBinary } from "../src/lib/render/ffmpeg-bin";
import { probeAudioDuration } from "../src/lib/render/probe";
import { runFfmpegMeasurement } from "../src/lib/quality/measure";

process.env.MEDIA_GENERATION_PROVIDER = "openvino-local";
const WATERMARK = "REVIEW DRAFT - keyframes not approved";

async function loadEpisode(code: string) {
  const episode = await prisma.episode.findFirst({
    where: { code },
    include: {
      series: true,
      characterAssignments: { select: { characterId: true } },
      scenes: {
        orderBy: { sceneNumber: "asc" },
        include: {
          shots: { orderBy: { shotNumber: "asc" } },
          dialogueLines: { orderBy: { lineNumber: "asc" }, include: { character: true } },
        },
      },
    },
  });
  if (!episode) throw new Error(`Episode ${code} not found.`);
  return episode;
}

function log(step: string, data: Record<string, unknown>) {
  console.log(JSON.stringify({ step, ...data }));
}

async function main() {
  const code = process.argv[2];
  if (!code) throw new Error("Usage: produce-random-rooms-review.ts <episodeCode> [--skip-generation]");
  const skipGeneration = process.argv.includes("--skip-generation");
  const episode = await loadEpisode(code);
  const ffmpegPath = await resolveFfmpegBinary("ffmpeg");
  const ffprobePath = process.env.FFPROBE_PATH?.trim() || (await resolveFfmpegBinary("ffprobe"));
  if (!ffmpegPath || !ffprobePath) throw new Error("FFmpeg was not found.");

  if (!skipGeneration) {
    const shots = episode.scenes.flatMap((scene) => scene.shots.map((shot) => ({ shot, scene })));
    // The same characters the keyframes will place, so every one of them has a reference first.
    const characterIds = new Set<string>();
    for (const { scene, shot } of shots) {
      for (const id of shotCharacterIds({ id: shot.id, scene: { dialogueLines: scene.dialogueLines, episode: { characterAssignments: episode.characterAssignments } } })) characterIds.add(id);
    }
    for (const characterId of characterIds) {
      if (await referenceForCharacter(characterId)) continue;
      const started = Date.now();
      const created = await generateCharacterReferenceCandidates(characterId, 3);
      log("references", { characterId, created: created.map((asset) => asset.id), seconds: Math.round((Date.now() - started) / 1000) });
    }
    for (const { shot } of shots) {
      const started = Date.now();
      const result = await submitShotImageJob(shot.id, { regenerate: true });
      log("keyframe", { shotId: shot.id, result: (result as { id?: string })?.id ?? null, seconds: Math.round((Date.now() - started) / 1000) });
    }
    await unloadLocalImageModel();
    for (const line of episode.scenes.flatMap((scene) => scene.dialogueLines)) {
      const result = await synthesizeDialogueVoice(line.id, { regenerate: true });
      log("voice", { lineId: line.id, character: line.character?.code, result: (result as { id?: string })?.id ?? null });
    }
  }

  // Animatic: one beat per line on its shot's newest keyframe; a shot with no line holds for its planned length.
  const fresh = await loadEpisode(code);
  const beats: Array<StorySceneInput & { text?: string; keyframeId: string; keyframeStatus: string; voiceId?: string; references?: unknown }> = [];
  for (const scene of fresh.scenes) {
    for (const shot of scene.shots) {
      const keyframe = await prisma.mediaAsset.findFirst({
        where: { shotId: shot.id, assetType: "IMAGE_KEYFRAME", status: { in: ["READY", "APPROVED"] }, localPath: { not: null } },
        orderBy: { createdAt: "desc" },
      });
      if (!keyframe?.localPath) throw new Error(`Shot ${shot.id} has no keyframe.`);
      const metadata = (keyframe.metadata ?? {}) as Record<string, unknown>;
      const lines = scene.dialogueLines.filter((line) => line.shotId === shot.id || (!line.shotId && shot.shotNumber === 1));
      const base = { assetPath: keyframe.localPath, kind: "image" as const, rights: "ai-generated" as const, keyframeId: keyframe.id, keyframeStatus: keyframe.status, references: metadata.references };
      if (!lines.length) beats.push({ ...base, spokenSec: shot.durationSec });
      for (const line of lines) {
        const voice = await prisma.mediaAsset.findFirst({
          where: { dialogueLineId: line.id, assetType: "VOICE_AUDIO", status: { in: ["READY", "APPROVED"] }, localPath: { not: null } },
          orderBy: { createdAt: "desc" },
        });
        if (!voice?.localPath) throw new Error(`Line ${line.id} has no voice.`);
        beats.push({ ...base, voicePath: voice.localPath, voiceId: voice.id, spokenSec: await probeAudioDuration(voice.localPath, ffmpegPath), text: line.text });
      }
    }
  }
  beats[0]!.title = fresh.title;

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const directory = path.join(episodeMediaDirectory(fresh.series.slug, fresh.code, "review"), stamp);
  await mkdir(directory, { recursive: true });
  const format = fresh.targetAspectRatio === "16:9" ? "long" : "short";
  const size = format === "long" ? { width: 1280, height: 720 } : { width: 720, height: 1280 };
  const draft = buildStoryEdl({ templateId: "random-rooms-review-animatic-v1", ...size, platform: format === "long" ? "long" : "shorts", scenes: beats, captions: { timing: "approximate" }, watermark: WATERMARK });

  const aligned: Array<{ timing: "measured" | "approximate"; words: Array<{ word: string; startMs: number; endMs: number }> }> = [];
  for (const [index, beat] of beats.entries()) {
    if (!beat.voicePath || !beat.text) continue;
    const words = await alignWordsToAudio({ text: beat.text, audioPath: beat.voicePath, startMs: 0, endMs: Math.round(beat.spokenSec * 1000) });
    const offset = Math.round(draft.scenes[index]!.voiceStartSec * 1000);
    aligned.push({ timing: words.timing, words: words.words.map((word) => ({ word: word.word, startMs: word.startMs + offset, endMs: word.endMs + offset })) });
  }
  const measured = aligned.length > 0 && aligned.every((line) => line.timing === "measured");
  const lines = aligned.flatMap((line, index) => chunkCaptionLines(line.words, { ...captionLimitsForFormat(format), nextStartMs: aligned[index + 1]?.words[0]?.startMs }));
  const built = buildAssKaraokeWithStats({ lines, platform: format === "long" ? "long" : "shorts", timingKind: measured ? "measured" : "approximate", cpsPolicy: "report" });
  const assPath = path.join(directory, "captions.ass");
  await writeFile(assPath, built.ass, "utf8");

  const { edl, scenes } = buildStoryEdl({ templateId: "random-rooms-review-animatic-v1", ...size, platform: format === "long" ? "long" : "shorts", scenes: beats, captions: { assPath, timing: measured ? "measured" : "approximate" }, watermark: WATERMARK });
  const outputPath = path.join(directory, "review.mp4");
  const result = await executeEdl({
    ffmpegPath,
    edl,
    outputPath,
    partialPath: path.join(directory, ".review.partial.mp4"),
    preset: "veryfast",
    crf: 22,
    fontFile: process.platform === "win32" ? "C\\\\:/Windows/Fonts/arialbd.ttf" : "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  });
  await writeFile(path.join(directory, "edl.json"), `${JSON.stringify(edl, null, 2)}\n`, "utf8");
  const qc = await runFfmpegMeasurement({ ffmpegPath, ffprobePath, mediaPath: outputPath });
  const report = {
    kind: "random-rooms-review-draft",
    episode: { id: fresh.id, code: fresh.code, title: fresh.title },
    output: outputPath,
    checksum: result.checksum,
    durationSec: result.plan.durationSec,
    watermark: WATERMARK,
    approvals: "none: every keyframe and reference used here still needs the owner's decision",
    captions: { timing: measured ? "measured" : "approximate", stats: built.stats },
    edit: result.plan.applied,
    beats: beats.map((beat, index) => ({
      keyframeAssetId: beat.keyframeId,
      keyframeStatus: beat.keyframeStatus,
      references: beat.references ?? null,
      voiceAssetId: beat.voiceId ?? null,
      line: beat.text ?? null,
      startSec: scenes[index]!.clipStartSec,
    })),
    qc: { passed: qc.passed, loudnessLUFS: qc.loudnessLUFS, truePeakDb: qc.truePeakDb, checks: qc.checks },
  };
  await writeFile(path.join(directory, "review.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
  log("review", { output: outputPath, durationSec: result.plan.durationSec, qcPassed: qc.passed, captions: report.captions });
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.stack : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

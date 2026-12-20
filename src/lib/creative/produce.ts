import { execFile } from "node:child_process";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { prisma } from "@/lib/prisma";
import { resolveMediaPath } from "@/lib/media/storage";
import { sha256File } from "@/lib/render/encode";
import { resolveFfmpegBinary } from "@/lib/render/ffmpeg-bin";
import { buildRenderManifest } from "@/lib/render/manifest";
import { captionsToSrt } from "@/lib/render/plan";
import { probeAudioDuration, probePlayableVideo } from "@/lib/render/probe";
import { compressLongPauses, trimSpeechEdges } from "@/lib/render/audio-trim";
import { synthesizeLocalSpeech } from "@/lib/tts/synthesize";
import { speechRateCps } from "@/lib/voice/pacing";
import { alignWordsToAudio } from "@/lib/captions/align";
import { assertResourcesForHeavyJob, recordBenchmark } from "@/lib/runtime/resource-manager";
import { characterLayout, compositeLocal, generateLocalImage, localImageConfig, localImageHealth, unloadLocalImageModel, type LocalImageResult } from "@/lib/image/local-image";
import { executeEdl } from "@/lib/edit/live";
import { runFfmpegMeasurement } from "@/lib/quality/measure";
import { resolveStyle, type ContentStyle } from "@/lib/creative/styles";
import { writeCreativeScript, type FactSheetEntry, type WriterLog } from "@/lib/creative/writer";
import { checkCreativeScript, type CreativeScript } from "@/lib/creative/script-check";
import { planStoryboard, type StoryboardShot } from "@/lib/creative/storyboard";
import { cosine, generateCheckedShot, type ShotAttempt } from "@/lib/creative/image-qc";
import { buildStyledAss, type TimedWord } from "@/lib/creative/captions";
import { buildCreativeEdl, planTimeline, type ShotAsset, type VoicedBeat } from "@/lib/creative/timeline";
import { evaluateCreativeGate, type CorrectionAction, type CreativeGateReport } from "@/lib/creative/gate";
import { buildPublishingPack, scriptMarkdown } from "@/lib/creative/publishing";

const execFileAsync = promisify(execFile);
const TITLE_FONT = process.platform === "win32" ? "C\\\\:/Windows/Fonts/arialbd.ttf" : "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf";
const SIZE = { width: 720, height: 1280 };
/** SD 1.5 class models duplicate subjects in very tall frames; 512x768 is cropped to 9:16 by the camera. */
const IMAGE_SIZE = { width: 512, height: 768 };
const TARGET_CPS = 16;

export type CastMember = { name: string; look: string; personality: string; voice: string; referenceImagePath?: string; color?: string };

export type ProduceInput = {
  channelId: string;
  topic: string;
  styleId: ContentStyle["id"];
  brief?: string;
  facts?: FactSheetEntry[];
  cast?: CastMember[];
  /** A label for the library and the publishing pack, for example "Showcase". */
  label?: string;
  /** On-screen limitation label (Random Rooms: still frames, no lip sync). */
  watermark?: string;
  /** A script already written and checked: skips the writer (used for re-renders). */
  script?: CreativeScript;
  maxCorrectionRounds?: number;
  log?: (event: Record<string, unknown>) => void;
};

type VoiceTake = VoicedBeat & { words: Array<{ word: string; startMs: number; endMs: number }>; timing: "measured" | "approximate"; speed: number; cps: number; provider: string };
type ShotRecord = { shot: StoryboardShot; attempts: ShotAttempt[]; chosen: ShotAttempt; image: LocalImageResult; foregroundPath?: string; parallaxNote?: string; anchorSimilarity: number | null };

async function voiceBeat(input: { text: string; voice: string; speed: number; outputPath: string; ffmpegPath: string }) {
  const speech = await synthesizeLocalSpeech({ text: input.text, voice: input.voice, speed: input.speed, language: "en", outputPath: input.outputPath });
  await trimSpeechEdges({ ffmpegPath: input.ffmpegPath, audioPath: input.outputPath, probeDuration: (filePath) => probeAudioDuration(filePath, input.ffmpegPath) });
  await compressLongPauses({ ffmpegPath: input.ffmpegPath, audioPath: input.outputPath });
  return { provider: speech.provider, spokenSec: await probeAudioDuration(input.outputPath, input.ffmpegPath) };
}

async function makeLayers(imagePath: string, directory: string, shotId: string) {
  const base = localImageConfig().baseUrl;
  const foreground = path.join(directory, `${shotId}-fg.png`);
  const background = path.join(directory, `${shotId}-bg.png`);
  const response = await fetch(`${base}/layers`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image_path: imagePath, foreground_path: foreground, background_path: background }),
    signal: AbortSignal.timeout(120_000),
  });
  const body = (await response.json().catch(() => ({}))) as { ok?: boolean; coverage?: number; reason?: string; error?: string };
  if (!response.ok || !body.ok) return { note: body.reason ?? body.error ?? `layers ${response.status}`, coverage: body.coverage };
  return { foreground, background, coverage: body.coverage };
}

export async function produceCreativeVideo(input: ProduceInput) {
  const log = input.log ?? (() => undefined);
  const style = resolveStyle(input.styleId);
  const started = Date.now();
  await assertResourcesForHeavyJob("render");
  const ffmpegPath = await resolveFfmpegBinary("ffmpeg");
  const ffprobePath = process.env.FFPROBE_PATH?.trim() || (await resolveFfmpegBinary("ffprobe"));
  if (!ffmpegPath || !ffprobePath) throw new Error("Local FFmpeg was not found.");
  const imageHealth = await localImageHealth();
  if (!imageHealth.available) throw new Error(`Local image model unavailable: ${imageHealth.reason}`);

  const project = await prisma.videoProject.create({
    data: {
      channelId: input.channelId,
      topic: input.topic.slice(0, 300),
      pillar: style.label,
      videoType: "short",
      targetLength: "45-60 seconds",
      language: "English",
      status: "editing",
      productionStage: "creative-workflow",
      notes: `${input.label ?? "Creative workflow"} · ${style.label}. Local providers only. Not published; manual upload only.`,
    },
  });
  log({ step: "project", projectId: project.id });

  // 1. Script: written, validated, and corrected before any voice or picture is made.
  let writerLog: WriterLog | null = null;
  let script: CreativeScript;
  if (input.script) script = input.script;
  else {
    const written = await writeCreativeScript({ topic: input.topic, style, projectId: project.id, brief: input.brief, facts: input.facts, cast: input.cast });
    script = written.script;
    writerLog = written.log;
  }
  let check = checkCreativeScript(script, style);
  log({ step: "script", title: script.title, pass: check.pass, words: check.wordCount, issues: check.issues.map((issue) => `${issue.severity}:${issue.code}:${issue.beat}`) });
  if (check.issues.some((issue) => issue.severity === "block")) {
    throw new Error(`Script blocked before production: ${check.issues.filter((issue) => issue.severity === "block").map((issue) => `${issue.code} "${issue.evidence}"`).join("; ")}`);
  }

  // Free the language model before speech and pictures: this laptop cannot hold all three in RAM.
  await fetch(`${(process.env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434").replace(/\/$/, "")}/api/generate`, {
    method: "POST",
    body: JSON.stringify({ model: process.env.OLLAMA_MODEL?.trim() || "qwen2.5:3b", keep_alive: 0 }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => undefined);

  const revision = await prisma.scriptVersion.create({
    data: {
      projectId: project.id,
      scriptType: "shorts",
      versionName: `Creative workflow (${style.id})`,
      hook: script.beats[0]?.narration ?? "",
      intro: script.beats[1]?.narration ?? "",
      body: script.beats.slice(2, -1).map((beat) => `## ${beat.role}\n\n${beat.narration}`).join("\n\n"),
      cta: "",
      outro: script.beats[script.beats.length - 1]?.narration ?? "",
      visualNotes: script.beats.map((beat) => `${beat.visual.shot}: ${beat.visual.subject}, ${beat.visual.action}, ${beat.visual.setting}`),
      onScreenText: [],
      contentMarkdown: scriptMarkdown(script, style, check),
      structuredOutput: JSON.parse(JSON.stringify(script)),
      beatsJson: JSON.parse(JSON.stringify(script.beats)),
      critiqueSummary: JSON.parse(JSON.stringify({ issues: check.issues, writer: writerLog })),
      templateId: style.id,
    },
  });
  const directory = resolveMediaPath(["projects", project.id, "renders", revision.id, "short"]);
  const shotsDir = path.join(directory, "shots");
  await mkdir(shotsDir, { recursive: true });

  // 2. Voice every beat with the delivery its emotion asks for, then measure and align it.
  const voiceFor = (speaker?: string) => input.cast?.find((member) => member.name === speaker)?.voice ?? style.voice.kokoroVoice;
  const takes: VoiceTake[] = [];
  const voiceAll = async (overrides: Record<string, number> = {}) => {
    takes.length = 0;
    for (const [index, beat] of script.beats.entries()) {
      const outputPath = path.join(directory, `voice-${index + 1}-${beat.role}.wav`);
      let speed = overrides[beat.role] ?? style.voice.speedByEmotion[beat.emotion];
      let voiced = await voiceBeat({ text: beat.narration, voice: voiceFor(beat.speaker), speed, outputPath, ffmpegPath });
      let cps = speechRateCps(beat.narration, voiced.spokenSec);
      if (cps > TARGET_CPS + 0.5 && overrides[beat.role] === undefined) {
        speed = Math.max(0.85, Math.round(speed * (TARGET_CPS / cps) * 100) / 100);
        voiced = await voiceBeat({ text: beat.narration, voice: voiceFor(beat.speaker), speed, outputPath, ffmpegPath });
        cps = speechRateCps(beat.narration, voiced.spokenSec);
      }
      const aligned = await alignWordsToAudio({ text: beat.narration, audioPath: outputPath, startMs: 0, endMs: Math.round(voiced.spokenSec * 1000) });
      takes.push({ role: beat.role, emotion: beat.emotion, speaker: beat.speaker, voicePath: outputPath, spokenSec: voiced.spokenSec, words: aligned.words.map(({ word, startMs, endMs }) => ({ word, startMs, endMs })), timing: aligned.timing, speed, cps: Math.round(cps * 10) / 10, provider: voiced.provider });
    }
    log({ step: "voice", beats: takes.map((take) => `${take.role} ${take.spokenSec.toFixed(1)}s ${take.cps}cps x${take.speed}`) });
  };
  await voiceAll();

  // 3. Storyboard and pictures: every shot is generated, measured, and regenerated on a defect.
  await assertResourcesForHeavyJob("image");
  let shots = planStoryboard(script, style, takes.map((take) => take.spokenSec));
  const records = new Map<string, ShotRecord>();
  let anchorPath: string | null = null;
  let anchorEmbedding: number[] | undefined;
  // Cast shots: one empty room plate for the whole episode, the characters cut out of their reference
  // sheets and placed on it, then a light img2img pass to blend them in. Same look in every shot.
  let roomPlate: string | null = null;
  const castWithRefs = (input.cast ?? []).filter((member) => member.referenceImagePath);
  const castComposite = async (shot: StoryboardShot) => {
    if (!castWithRefs.length || shot.type === "insert" || shot.type === "cutaway") return null;
    if (!roomPlate) {
      roomPlate = path.join(shotsDir, "room-plate.png");
      await generateLocalImage({ prompt: `${style.visual.look}, empty unoccupied room interior, ${script.world.setting}, still life of the set, wide angle, full frame`, width: IMAGE_SIZE.width, height: IMAGE_SIZE.height, seed: 4242, outputPath: roomPlate });
    }
    const speaker = castWithRefs.find((member) => member.name === shot.speaker);
    const close = shot.type === "reaction" || shot.type === "close";
    const members = close ? [speaker ?? castWithRefs[0]!] : speaker ? [speaker, ...castWithRefs.filter((member) => member !== speaker)] : castWithRefs;
    const layout = close ? [{ centerX: 0.5, bottomY: 1.02, heightFrac: 0.82, flip: false }] : characterLayout(members.length);
    const compositePath = path.join(shotsDir, `${shot.id}-composite.png`);
    await compositeLocal({ backgroundPath: roomPlate, width: IMAGE_SIZE.width, height: IMAGE_SIZE.height, outputPath: compositePath, layers: members.map((member, index) => ({ imagePath: member.referenceImagePath!, ...layout[index]! })) });
    return compositePath;
  };
  const generateShot = async (shot: StoryboardShot, seedOffset = 0) => {
    const composite = await castComposite(shot);
    const init = composite
      ? { imagePath: composite, strength: 0.45, everyAttempt: true }
      : shot.anchor === "environment" && anchorPath
        ? { imagePath: anchorPath, strength: 0.72 }
        : undefined;
    const result = await generateCheckedShot({ prompt: shot.prompt, simplePrompt: shot.simplePrompt, matchText: shot.matchText, width: IMAGE_SIZE.width, height: IMAGE_SIZE.height, seed: shot.seed + seedOffset, outputDir: shotsDir, name: shot.id, maxAttempts: 3, init });
    if (shot.anchor === "environment" && !anchorPath && result.chosen.verdict.accept) {
      anchorPath = result.image.path;
      anchorEmbedding = result.chosen.analysis.clip?.embedding;
    }
    const anchorSimilarity = shot.anchor === "environment" && anchorPath && anchorPath !== result.image.path ? cosine(result.chosen.analysis.clip?.embedding, anchorEmbedding) : null;
    const record: ShotRecord = { shot, attempts: result.attempts, chosen: result.chosen, image: result.image, anchorSimilarity };
    records.set(shot.id, record);
    log({ step: "shot", id: shot.id, type: shot.type, accepted: result.chosen.verdict.accept, tries: result.attempts.length, clip: result.chosen.analysis.clip?.promptSimilarity, reasons: result.chosen.verdict.reasons });
    return record;
  };
  for (const shot of shots) await generateShot(shot);
  await unloadLocalImageModel();

  // Depth: wide and medium shots with a clear subject get a foreground cutout and a filled plate.
  const addLayers = async (record: ShotRecord) => {
    if (!(record.shot.type === "wide" || record.shot.type === "medium") || !record.chosen.verdict.accept) return;
    const layers = await makeLayers(record.image.path, shotsDir, record.shot.id);
    if ("foreground" in layers && layers.foreground) {
      record.foregroundPath = layers.foreground;
      record.parallaxNote = `subject covers ${Math.round((layers.coverage ?? 0) * 100)}% of the frame`;
    } else record.parallaxNote = layers.note;
  };
  for (const record of records.values()) await addLayers(record);

  // 4. Edit, render, measure, judge; then targeted corrections and a re-render, at most maxCorrectionRounds.
  const rounds: Array<{ round: number; gate: CreativeGateReport; corrections: CorrectionAction[]; applied: string[]; outputPath: string }> = [];
  let captionWords = style.captions.maxWordsPerLine;
  let maxShotSec = style.editing.maxShotSec;
  let rendered: Awaited<ReturnType<typeof renderOnce>> | null = null;

  async function renderOnce(round: number) {
    const timeline = planTimeline({ beats: takes, shots, style, maxShotSec });
    const words: TimedWord[] = timeline.beats.flatMap((beat, index) => {
      const take = takes[index]!;
      const emphasis = new Set(script.beats[index]!.emphasis.map((word) => word.toLowerCase()));
      return take.words.map((word) => ({
        word: word.word,
        startMs: Math.round(word.startMs + beat.voiceStartSec * 1000),
        endMs: Math.round(word.endMs + beat.voiceStartSec * 1000),
        emphasis: emphasis.has(word.word.toLowerCase().replace(/[^a-z0-9']/g, "")),
        speaker: take.speaker,
      }));
    });
    const timing = takes.every((take) => take.timing === "measured") ? "measured" : "approximate";
    const speakerColors = Object.fromEntries((input.cast ?? []).filter((member) => member.color).map((member) => [member.name, member.color!]));
    const captions = buildStyledAss({ words, look: { ...style.captions, maxWordsPerLine: captionWords }, timing, speakerColors });
    const assPath = path.join(directory, "captions.ass");
    const srtPath = path.join(directory, "captions.srt");
    await writeFile(assPath, captions.ass, "utf8");
    await writeFile(srtPath, captionsToSrt(captions.chunks.map((chunk) => ({ text: chunk.words.map((word) => word.word).join(" "), startMs: chunk.startMs, endMs: chunk.endMs }))), "utf8");

    const assets: ShotAsset[] = [...records.values()].map((record) => ({ shotId: record.shot.id, imagePath: record.image.path, backgroundPath: record.foregroundPath ? path.join(shotsDir, `${record.shot.id}-bg.png`) : undefined, foregroundPath: record.foregroundPath }));
    const built = buildCreativeEdl({ timeline, assets, style, palette: script.world.palette, width: SIZE.width, height: SIZE.height, captionsAssPath: assPath, captionTiming: timing, watermark: input.watermark });
    const outputPath = path.join(directory, round === 0 ? "final.mp4" : `final-r${round}.mp4`);
    const encoded = await executeEdl({ ffmpegPath: ffmpegPath!, edl: built.edl, outputPath, partialPath: path.join(directory, ".final.partial.mp4"), preset: "veryfast", crf: 21, fontFile: TITLE_FONT });
    const measured = await runFfmpegMeasurement({ ffmpegPath: ffmpegPath!, ffprobePath: ffprobePath!, mediaPath: outputPath, captionsCps: captions.report.maxCps, plannedDurationSec: timeline.totalSec });
    const clipStarts = encoded.plan.clipStartsSec;
    const gate = evaluateCreativeGate({
      style,
      script,
      scriptIssues: check.issues,
      hook: writerLog?.hooks[0] ?? null,
      beats: timeline.beats.map((beat, index) => ({ role: beat.role, emotion: beat.emotion, voiceStartSec: beat.voiceStartSec, voiceEndSec: beat.voiceEndSec, cps: takes[index]!.cps, speed: takes[index]!.speed, speaker: beat.speaker })),
      shots: timeline.clips.map((clip, index) => {
        const record = records.get(clip.shot.id)!;
        return {
          id: `${clip.shot.id}${clip.segment === "tight" ? "t" : ""}`,
          beatRole: clip.shot.beatRole,
          type: clip.segment === "tight" ? "close" : clip.shot.type,
          camera: built.edl.video[index]!.motion?.camera ?? "push-in",
          startSec: clipStarts[index] ?? clip.startSec,
          durationSec: clip.durationSec,
          verdict: record.chosen.verdict,
          promptSimilarity: record.chosen.analysis.clip?.promptSimilarity ?? null,
          parallax: Boolean(built.edl.video[index]!.layers),
          anchorSimilarity: record.anchorSimilarity,
          kind: "image" as const,
          embedding: record.chosen.analysis.clip?.embedding,
        };
      }),
      captions: captions.report,
      captionTiming: timing,
      transitions: built.transitions,
      sfx: built.sfx,
      musicMoods: built.moods,
      totalSec: encoded.plan.durationSec,
      applied: encoded.plan.applied,
    });
    log({ step: "render", round, output: outputPath, durationSec: encoded.plan.durationSec, technicalPass: measured.passed, creativePass: gate.pass, overall: gate.overall, failed: gate.results.filter((item) => !item.pass).map((item) => item.criterion) });
    return { timeline, captions, built, encoded, measured, gate, outputPath, timing };
  }

  for (let round = 0; ; round += 1) {
    rendered = await renderOnce(round);
    const corrections = rendered.gate.corrections;
    rounds.push({ round, gate: rendered.gate, corrections, applied: [], outputPath: rendered.outputPath });
    if (rendered.gate.pass || round >= (input.maxCorrectionRounds ?? 1) || !corrections.length) break;
    const applied = rounds[rounds.length - 1]!.applied;
    const revoice: Record<string, number> = {};
    let rewrite: { role: string; reason: string } | null = null;
    let regenerated = false;
    for (const correction of corrections) {
      if (correction.action === "regenerate-shots" && correction.shotIds.length) {
        for (const id of [...new Set(correction.shotIds.map((value) => value.replace(/t$/, "")))]) {
          const record = records.get(id);
          if (!record) continue;
          const fresh = await generateShot(record.shot, 104_729 * (round + 1));
          if (fresh.chosen.verdict.score < record.chosen.verdict.score) records.set(id, record);
          else {
            regenerated = true;
            applied.push(`regenerated ${id}`);
          }
        }
      } else if (correction.action === "vary-shots" && correction.shotIds.length) {
        // Re-plan a near-repeat at the next size for its role and a new angle, then generate it fresh.
        for (const id of [...new Set(correction.shotIds)]) {
          const index = shots.findIndex((shot) => shot.id === id);
          const record = records.get(id);
          if (index < 0 || !record) continue;
          const old = shots[index]!;
          const nextType: StoryboardShot["type"] = old.type === "close" ? "medium" : old.type === "medium" ? "wide" : old.type === "wide" ? "insert" : "close";
          const varied = { ...old, type: nextType, prompt: old.prompt.replace(/^(.*?)(close-up of the face of|extreme close-up detail of|close-up of|medium shot of|wide establishing shot of|atmospheric shot of)/, (_, look: string) => `${look}${nextType === "wide" ? "wide establishing shot of" : nextType === "medium" ? "medium shot of" : nextType === "insert" ? "extreme close-up detail of" : "close-up of"}`) + ", different composition", seed: old.seed + 31337 };
          shots[index] = varied;
          const fresh = await generateShot(varied, 7);
          if (!fresh.chosen.verdict.accept && record.chosen.verdict.accept) {
            shots[index] = old;
            records.set(id, record);
          } else {
            regenerated = true;
            applied.push(`varied ${id} to ${nextType}`);
          }
        }
      } else if (correction.action === "revoice-beat") {
        revoice[correction.role] = correction.speed;
        applied.push(`revoiced ${correction.role} at ${correction.speed.toFixed(2)}`);
      } else if (correction.action === "recut") {
        maxShotSec = correction.maxShotSec;
        applied.push(`recut with ${maxShotSec} s maximum shot`);
      } else if (correction.action === "rechunk-captions") {
        captionWords = correction.maxWordsPerLine;
        applied.push(`captions at ${captionWords} words per line`);
      } else if (correction.action === "rewrite-beat" && !rewrite && !input.script) {
        rewrite = { role: correction.role, reason: correction.reason };
      }
    }
    if (regenerated) {
      await unloadLocalImageModel();
      for (const record of records.values()) if (!record.foregroundPath) await addLayers(record);
    }
    if (rewrite) {
      const { rewriteBeat } = await import("@/lib/creative/rewrite");
      const updated = await rewriteBeat({ script, style, role: rewrite.role, reason: rewrite.reason, projectId: project.id, facts: input.facts });
      const updatedCheck = checkCreativeScript(updated, style);
      const weight = (result: typeof check) => result.issues.filter((issue) => issue.severity === "block").length * 10 + result.issues.filter((issue) => issue.severity === "fix").length;
      if (weight(updatedCheck) <= weight(check)) {
        script = updated;
        check = updatedCheck;
        applied.push(`rewrote ${rewrite.role}: ${rewrite.reason}`);
        shots = shots.map((shot) => ({ ...shot, narration: script.beats[shot.beatIndex]?.narration ?? shot.narration }));
      } else applied.push(`rewrite of ${rewrite.role} rejected (made the script worse)`);
    }
    if (Object.keys(revoice).length || applied.some((item) => item.startsWith("rewrote"))) await voiceAll(revoice);
    if (!applied.length) break;
    log({ step: "corrections", round, applied });
  }
  const final = rendered!;
  // The last round is the final: keep it at final.mp4 and the first cut beside it for comparison.
  const finalPath = path.join(directory, "final.mp4");
  if (final.outputPath !== finalPath) {
    await copyFile(finalPath, path.join(directory, "final-r0.mp4"));
    await copyFile(final.outputPath, finalPath);
  }

  // 5. Records: EDL, render, manifest, script, storyboard, reports, publishing pack.
  const edlPath = path.join(directory, "edl.json");
  await writeFile(edlPath, `${JSON.stringify(final.built.edl, null, 2)}\n`, "utf8");
  const edlRecord = await prisma.editDecisionList.create({
    data: { projectId: project.id, revisionId: revision.id, version: 1, templateId: final.built.edl.templateId, timeline: JSON.parse(JSON.stringify({ edl: final.built.edl, applied: final.encoded.plan.applied, output: { path: finalPath, checksum: await sha256File(finalPath) } })), validatedAt: new Date() },
  });
  const thumbnailPath = path.join(directory, "thumbnail.jpg");
  await execFileAsync(ffmpegPath, ["-y", "-ss", "0.9", "-i", finalPath, "-frames:v", "1", "-q:v", "3", thumbnailPath], { timeout: 15_000, windowsHide: true });
  const probe = await probePlayableVideo(finalPath, ffmpegPath);
  const checksum = await sha256File(finalPath);
  const manifestPath = path.join(directory, "manifest.json");
  const manifest = buildRenderManifest({
    kind: "render-manifest",
    format: "short",
    aspectRatio: "9:16",
    width: SIZE.width,
    height: SIZE.height,
    durationMs: Math.round(final.encoded.plan.durationSec * 1000),
    engine: "standard",
    provider: "local-ffmpeg",
    output: { path: finalPath, checksum, mimeType: "video/mp4" },
    thumbnail: { path: thumbnailPath, checksum: await sha256File(thumbnailPath), mimeType: "image/jpeg" },
    chapters: final.timeline.beats.map((beat) => ({ startMs: Math.round(beat.windowStartSec * 1000), title: beat.role })),
    edit: { edlId: edlRecord.id, edlVersion: 1, edlPath, edlChecksum: await sha256File(edlPath), templateId: final.built.edl.templateId, applied: final.encoded.plan.applied },
    provenance: {
      rights: "original",
      generatedAt: new Date().toISOString(),
      ffmpeg: "local-ffmpeg",
      syntheticMedia: true,
      sources: [
        ...(await Promise.all(takes.map(async (take) => ({ role: "voice" as const, path: take.voicePath, checksum: await sha256File(take.voicePath), rights: "original" as const })))),
        ...(await Promise.all([...records.values()].map(async (record) => ({
          role: "image" as const,
          path: record.image.path,
          checksum: await sha256File(record.image.path),
          rights: "ai-generated" as const,
          generator: { provider: record.image.provider, model: record.image.model, license: record.image.license, device: record.image.device, seed: record.image.seed, steps: record.image.steps, prompt: record.image.prompt },
        })))),
      ],
    },
  });
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  const storyboardPath = path.join(directory, "storyboard.json");
  await writeFile(storyboardPath, `${JSON.stringify({
    style: style.id,
    imageModel: [...records.values()][0]?.image.model,
    imageSize: IMAGE_SIZE,
    world: script.world,
    shots: shots.map((shot) => {
      const record = records.get(shot.id);
      return {
        ...shot,
        image: record?.image.path,
        foreground: record?.foregroundPath ?? null,
        parallax: record?.parallaxNote ?? null,
        anchorSimilarity: record?.anchorSimilarity ?? null,
        attempts: record?.attempts.map((attempt) => ({ attempt: attempt.attempt, seed: attempt.seed, path: attempt.path, accepted: attempt.verdict.accept, score: attempt.verdict.score, reasons: attempt.verdict.reasons, clip: attempt.analysis.clip ? { promptSimilarity: attempt.analysis.clip.promptSimilarity, defects: attempt.analysis.clip.defects } : null, pixels: attempt.analysis.pixels })),
      };
    }),
  }, null, 2)}\n`, "utf8");

  const qualityPath = path.join(directory, "quality-report.json");
  await writeFile(qualityPath, `${JSON.stringify({ kind: "technical-qc", passed: final.measured.passed, loudnessLUFS: final.measured.loudnessLUFS, truePeakDb: final.measured.truePeakDb, checks: final.measured.checks, playback: { videoCodec: probe.codec, width: probe.width, height: probe.height, durationSec: probe.durationSec, playable: probe.playable } }, null, 2)}\n`, "utf8");
  const creativePath = path.join(directory, "creative-report.json");
  await writeFile(creativePath, `${JSON.stringify({
    kind: "creative-qc",
    disclaimer: final.gate.disclaimer,
    pass: final.gate.pass,
    overall: final.gate.overall,
    results: final.gate.results,
    rounds: rounds.map((round) => ({ round: round.round, overall: round.gate.overall, pass: round.gate.pass, failed: round.gate.results.filter((item) => !item.pass).map((item) => item.criterion), correctionsRequested: round.corrections, correctionsApplied: round.applied, output: round.outputPath })),
    script: { title: script.title, logline: script.logline, issues: check.issues, wordCount: check.wordCount },
    writer: writerLog ? { model: writerLog.model, concepts: writerLog.concepts, hooks: writerLog.hooks, beatAttempts: writerLog.beatAttempts, rewrites: writerLog.rewrites } : null,
    voice: takes.map((take) => ({ role: take.role, speaker: take.speaker ?? null, provider: take.provider, speed: take.speed, cps: take.cps, spokenSec: Math.round(take.spokenSec * 100) / 100, timing: take.timing })),
    captions: final.captions.report,
    edit: { applied: final.encoded.plan.applied, transitions: final.built.transitions, sfx: final.built.sfx, musicMoods: final.built.moods },
    limitations: [
      "Pictures are still frames from a local image model (LCM Dreamshaper v7) moved by a virtual camera; there is no generated video motion.",
      ...(input.cast?.length ? ["Characters do not move their mouths: there is no lip sync and no character animation."] : []),
      "CLIP image checks are rough signals; a human should still look at every shot.",
    ],
  }, null, 2)}\n`, "utf8");
  await writeFile(path.join(directory, "script.md"), scriptMarkdown(script, style, check), "utf8");
  const pack = buildPublishingPack({ script, style, hooks: writerLog?.hooks ?? [], durationSec: final.encoded.plan.durationSec, imageModel: [...records.values()][0]?.image.model ?? "local image model", voices: [...new Set(takes.map((take) => take.provider))], cast: input.cast, label: input.label });
  await writeFile(path.join(directory, "publishing-pack.json"), `${JSON.stringify(pack, null, 2)}\n`, "utf8");

  const saved = await prisma.projectRender.create({
    data: { projectId: project.id, revisionId: revision.id, format: "short", outputPath: finalPath, thumbnailPath, captionsPath: path.join(directory, "captions.srt"), manifestPath, checksum, width: probe.width, height: probe.height, durationMs: Math.round(probe.durationSec * 1000), voiceSource: takes[0]?.provider ?? "local-tts" },
  });
  await recordBenchmark("creative-render", { projectId: project.id, style: style.id, durationMs: Date.now() - started, shots: records.size, rounds: rounds.length, creativePass: final.gate.pass, overall: final.gate.overall });
  log({ step: "done", projectId: project.id, renderId: saved.id, output: finalPath, durationSec: probe.durationSec, technicalPass: final.measured.passed, creativePass: final.gate.pass, overall: final.gate.overall, elapsedSec: Math.round((Date.now() - started) / 1000) });
  return { project, revision, render: saved, gate: final.gate, measured: final.measured, directory, outputPath: finalPath };
}

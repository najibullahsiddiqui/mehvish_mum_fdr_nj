/** Voices, pictures and cast cut-outs for a storyboard. Everything is cached by content, so a retry or a
 * single-scene change only makes what is new. */
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { alignWordsToAudio } from "@/lib/captions/align";
import type { TimedWord } from "@/lib/creative/captions";
import { generateCheckedShot } from "@/lib/creative/image-qc";
import { generateLocalImage, localImageConfig, localImageHealth } from "@/lib/image/local-image";
import { resolveMediaPath } from "@/lib/media/storage";
import { prisma } from "@/lib/prisma";
import { compressLongPauses, trimSpeechEdges } from "@/lib/render/audio-trim";
import { probeAudioDuration } from "@/lib/render/probe";
import type { Puppet } from "@/lib/studio/direct";
import type { StoryboardScene } from "@/lib/studio/types";
import { synthesizeLocalSpeech } from "@/lib/tts/synthesize";

export type Take = { path: string; spokenSec: number; words: TimedWord[]; measured: boolean };
export type Picture = { image: string; foreground?: string; accepted: boolean };

const exists = (file: string) => stat(file).then(() => true).catch(() => false);
const digest = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 16);

async function healthy(url: string) {
  return fetch(`${url.replace(/\/$/, "")}/health`, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok).catch(() => false);
}

/** Starts the local speech, timing and picture services when they are not answering. */
export async function ensureServices(needPictures: boolean) {
  const urls = [process.env.LOCAL_TTS_URL?.trim() || "http://127.0.0.1:8880", process.env.LOCAL_ALIGN_URL?.trim() || "http://127.0.0.1:8091"];
  if (needPictures) urls.push(localImageConfig().baseUrl);
  const down = async () => (await Promise.all(urls.map(healthy))).some((ok) => !ok);
  if (!(await down())) return;
  await new Promise<void>((resolve, reject) => {
    const child = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.resolve("scripts/start-sidecars.ps1")], { stdio: "ignore", windowsHide: true });
    child.on("error", reject);
    child.on("exit", () => resolve());
  });
  for (let attempt = 0; attempt < 60 && (await down()); attempt += 1) await new Promise((resolve) => setTimeout(resolve, 2000));
  if (await down()) throw new Error("The local voice, timing or picture service did not start. See the sidecar logs.");
}

export async function voiceScene(scene: Pick<StoryboardScene, "narration" | "voice" | "speed">, directory: string, ffmpegPath: string): Promise<Take> {
  const folder = path.join(directory, "voice");
  await mkdir(folder, { recursive: true });
  const key = digest(`${scene.voice}|${scene.speed}|${scene.narration}`);
  const audio = path.join(folder, `${key}.wav`);
  const record = path.join(folder, `${key}.json`);
  const cached = await readFile(record, "utf8").then((text) => JSON.parse(text) as Take).catch(() => null);
  if (cached?.measured && (await exists(audio))) return { ...cached, path: audio };
  const speech = await synthesizeLocalSpeech({ text: scene.narration, voice: scene.voice, speed: scene.speed, language: "en", outputPath: audio });
  // A silent switch to another voice would change the channel's sound.
  if (speech.provider !== "local-tts") throw new Error(`Kokoro did not answer (got ${speech.provider}).`);
  await trimSpeechEdges({ ffmpegPath, audioPath: audio, probeDuration: (file) => probeAudioDuration(file, ffmpegPath) });
  await compressLongPauses({ ffmpegPath, audioPath: audio });
  const spokenSec = await probeAudioDuration(audio, ffmpegPath);
  const aligned = await alignWordsToAudio({ text: scene.narration, audioPath: audio, startMs: 0, endMs: Math.round(spokenSec * 1000) });
  const take: Take = { path: audio, spokenSec, words: aligned.words, measured: aligned.timing !== "approximate" };
  await writeFile(record, JSON.stringify(take));
  return take;
}

export async function unloadLanguageModel() {
  await fetch(`${(process.env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434").replace(/\/$/, "")}/api/generate`, {
    method: "POST",
    body: JSON.stringify({ model: process.env.OLLAMA_MODEL?.trim() || "qwen2.5:3b", keep_alive: 0 }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => undefined);
}

async function splitLayers(image: string) {
  const foreground = image.replace(/\.png$/, "-fg.png");
  const background = image.replace(/\.png$/, "-bg.png");
  const response = await fetch(`${localImageConfig().baseUrl}/layers`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image_path: image, foreground_path: foreground, background_path: background }),
    signal: AbortSignal.timeout(120_000),
  }).catch(() => null);
  const body = (await response?.json().catch(() => null)) as { ok?: boolean } | null;
  return body?.ok ? { foreground, background } : null;
}

export async function paintScene(scene: StoryboardScene, directory: string, portrait: boolean): Promise<Picture> {
  const folder = path.join(directory, "pictures");
  await mkdir(folder, { recursive: true });
  const name = digest(`${scene.imagePrompt}|${scene.seed}|${portrait}`);
  const record = path.join(folder, `${name}.json`);
  const cached = await readFile(record, "utf8").then((text) => JSON.parse(text) as Picture).catch(() => null);
  if (cached && (await exists(cached.image))) return cached;
  const health = await localImageHealth();
  if (!health.available) throw new Error(`Local image model unavailable: ${health.reason}`);
  const prompt = scene.imagePrompt!;
  const result = await generateCheckedShot({
    prompt,
    simplePrompt: prompt.split(",").slice(0, 2).join(","),
    matchText: scene.environment,
    width: portrait ? 512 : 768,
    height: portrait ? 768 : 512,
    seed: scene.seed,
    outputDir: folder,
    name,
    maxAttempts: 2,
  });
  const picture: Picture = { image: result.image.path, accepted: result.chosen.verdict.accept };
  const layers = scene.framing !== "close" && picture.accepted ? await splitLayers(picture.image) : null;
  if (layers) Object.assign(picture, { image: layers.background, foreground: layers.foreground });
  await writeFile(record, JSON.stringify(picture));
  return picture;
}

/** Reference pictures chosen by looking at the candidates; an owner-approved primary reference wins. */
const DEFAULT_REFERENCE: Record<string, string> = { REX: "REX-candidate-9.png", GLITCH: "GLITCH-candidate-10.png" };
const CAST_VOICE: Record<string, string> = { REX: "am_puck", GLITCH: "bf_emma" };

export async function randomRoomsCast() {
  const series = await prisma.randomRoomsSeries.findUnique({
    where: { slug: "random-rooms" },
    include: { rooms: { where: { active: true } }, characters: { where: { active: true, code: { in: ["REX", "GLITCH"] } }, include: { mediaAssets: { where: { assetType: "CHARACTER_REFERENCE" } } } } },
  });
  if (!series || series.characters.length < 2) throw new Error("Random Rooms needs Rex and Glitch in the database.");
  const cast = [...series.characters].sort((a, b) => b.code.localeCompare(a.code)).map((character) => {
    const chosen = character.mediaAssets.find((asset) => asset.isPrimary) ?? character.mediaAssets.find((asset) => asset.localPath?.endsWith(DEFAULT_REFERENCE[character.code]!));
    if (!chosen?.localPath) throw new Error(`${character.name} has no reference picture.`);
    return { id: character.id, name: character.name, look: character.visualDescription, personality: character.personality.join(", "), voice: CAST_VOICE[character.code]!, reference: chosen.localPath, approved: chosen.isPrimary };
  });
  return { seriesId: series.id, cast, rooms: series.rooms };
}

/** The character cut out of its reference picture, once. */
export async function cutout(reference: string, name: string): Promise<string> {
  const folder = resolveMediaPath(["studio", "cast"]);
  await mkdir(folder, { recursive: true });
  const copy = path.join(folder, `${name}-${digest(reference)}.png`);
  const foreground = copy.replace(/\.png$/, "-fg.png");
  if (await exists(foreground)) return foreground;
  await writeFile(copy, await readFile(reference));
  const layers = await splitLayers(copy);
  if (!layers) throw new Error(`Could not cut ${name} out of its reference picture.`);
  return layers.foreground;
}

export async function roomPlate(room: { code: string; description: string; visualStyle: string; lighting: string }, width: number, height: number) {
  const folder = resolveMediaPath(["studio", "rooms"]);
  await mkdir(folder, { recursive: true });
  const portrait = height > width;
  const file = path.join(folder, `${room.code}-${portrait ? "tall" : "wide"}.png`);
  if (!(await exists(file))) {
    await generateLocalImage({ prompt: `empty unoccupied room interior, ${room.description}, ${room.visualStyle}, ${room.lighting}, cartoon background, wide view, no people, no text`, width: portrait ? 512 : 768, height: portrait ? 768 : 512, seed: 4242, outputPath: file });
  }
  return file;
}

export type { Puppet };
export const run = (command: string, args: string[], cwd?: string) =>
  new Promise<void>((resolve, reject) => {
    execFile(command, args, { cwd, timeout: 90 * 60_000, maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (error, _out, stderr) => (error ? reject(new Error(String(stderr).slice(-600) || error.message)) : resolve()));
  });

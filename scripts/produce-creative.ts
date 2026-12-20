/**
 * Runs the creative workflow end to end with real local providers (Ollama, Kokoro, faster-whisper,
 * OpenVINO image model, CLIP and U2-Net checks, FFmpeg). Never publishes.
 *
 *   npx tsx scripts/produce-creative.ts story
 *   npx tsx scripts/produce-creative.ts curiosity
 *   npx tsx scripts/produce-creative.ts random-rooms
 *   npx tsx scripts/produce-creative.ts custom <story-thriller|curiosity-explainer|comedy-sketch> "<topic>" ["<direction>"]
 *
 * Writes everything into the render folder: final.mp4, script.md, storyboard.json, edl.json,
 * quality-report.json (technical), creative-report.json (creative gate), publishing-pack.json.
 */
import "../src/lib/env/load-local-env";
import { prisma } from "../src/lib/prisma";
import { produceCreativeVideo, type CastMember, type ProduceInput } from "../src/lib/creative/produce";
import { synthesizeLocalSpeech } from "../src/lib/tts/synthesize";
import { alignWordsToAudio } from "../src/lib/captions/align";
import path from "node:path";

/**
 * Showcases must use the intended providers. A sidecar can answer /health while its model files
 * are unreadable (seen after the D: drive locked during sleep), and the router would then quietly
 * fall back to Piper and approximate timing. One real line through Kokoro and the aligner first.
 */
async function preflight() {
  const root = process.env.CREATORPILOT_WRITE_ROOT || process.env.OUTPUT_ROOT || "C:/CreatorPilot-Staging";
  const out = path.join(root, "cache", "preflight", `voice-${Date.now()}.wav`);
  const text = "Preflight check for the voice and the timing.";
  const voiced = await synthesizeLocalSpeech({ text, voice: "am_michael", outputPath: out });
  if (voiced.provider !== "local-tts") throw new Error(`Preflight: Kokoro did not answer (fell back to ${voiced.provider}). Restart it: scripts/start-sidecars.ps1 -Restart kokoro`);
  const aligned = await alignWordsToAudio({ text, audioPath: out });
  if (aligned.timing !== "measured") throw new Error("Preflight: the aligner did not measure timing. Restart it: scripts/start-sidecars.ps1 -Restart align");
  console.log(JSON.stringify({ step: "preflight", voice: voiced.provider, timing: aligned.timing }));
}
import type { FactSheetEntry } from "../src/lib/creative/writer";

const SKY_FACTS: FactSheetEntry[] = [
  { text: "Sunlight looks white but is a mix of all the colours of the rainbow.", source: "NASA Space Place, Why Is the Sky Blue?" },
  { text: "Gas molecules in the air scatter blue light, which travels as shorter waves, much more than red light, which travels as longer waves. This is called Rayleigh scattering.", source: "NASA Space Place; UK Met Office, Why is the sky blue?" },
  { text: "Scattered blue light reaches our eyes from every direction of the sky, so the whole sky looks blue.", source: "NASA Space Place, Why Is the Sky Blue?" },
  { text: "Violet light scatters even more than blue, but sunlight contains less violet and our eyes are more sensitive to blue, so the sky looks blue rather than violet.", source: "UK Met Office, Why is the sky blue?" },
  { text: "At sunset, sunlight passes through much more air before it reaches us, so most of the blue light is scattered away along the path.", source: "NASA Space Place, Why Is the Sky Blue?" },
  { text: "The light that is left is mostly orange and red, which is why sunsets glow in those colours.", source: "NASA Space Place, Why Is the Sky Blue?" },
  { text: "On Mars the daytime sky looks butterscotch and the sunsets look blue, because fine Martian dust scatters light differently from air.", source: "NASA JPL, Curiosity rover sunset in Gale Crater (2015)" },
];

async function randomRoomsCast(): Promise<CastMember[]> {
  const characters = await prisma.character.findMany({
    where: { name: { in: ["Rex", "Glitch"] } },
    include: { mediaAssets: { where: { assetType: "CHARACTER_REFERENCE", status: { in: ["READY", "APPROVED"] }, localPath: { not: null } }, orderBy: [{ isPrimary: "desc" }, { createdAt: "desc" }] } },
  });
  const voice: Record<string, string> = { Rex: "am_puck", Glitch: "bf_emma" };
  const color: Record<string, string> = { Rex: "&H0055AAFF", Glitch: "&H00FFE15A" };
  // Primary (owner's pick) first; otherwise the candidate whose CLIP brief match is best. Not a selection:
  // the run records which look it used, and the candidate stays non-primary.
  const margin = (metadata: unknown) => {
    const value = (metadata as { lookMatch?: { margin?: number } | null } | null)?.lookMatch?.margin;
    return typeof value === "number" ? value : -1;
  };
  // RR_DRAFT_LOOKS="Rex=REX-candidate-9,Glitch=GLITCH-candidate-9" names the candidate a review draft uses
  // when no primary exists (brief-match margins from different prompt versions are not comparable).
  // It never sets isPrimary or approves anything.
  const draftLooks = new Map((process.env.RR_DRAFT_LOOKS ?? "").split(",").map((pair) => pair.split("=").map((part) => part.trim())).filter((pair) => pair.length === 2 && pair[0] && pair[1]) as Array<[string, string]>);
  for (const character of characters) {
    const wanted = draftLooks.get(character.name);
    const named = (asset: { localPath: string | null }) => Boolean(wanted && asset.localPath?.includes(wanted));
    character.mediaAssets.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || Number(named(b)) - Number(named(a)) || margin(b.metadata) - margin(a.metadata) || b.createdAt.getTime() - a.createdAt.getTime());
    const used = character.mediaAssets[0];
    console.log(JSON.stringify({ step: "cast-look", character: character.name, assetId: used?.id ?? null, path: used?.localPath ?? null, primary: used?.isPrimary ?? false, chosenForDraft: used ? named(used) : false, lookMatch: margin(used?.metadata) }));
  }
  return characters.map((character) => ({
    name: character.name,
    look: [character.visualDescription, ...(character.signatureTraits ?? [])].filter(Boolean).join(", ").slice(0, 160),
    personality: [character.personality, character.speakingStyle].filter(Boolean).join("; ").slice(0, 200),
    voice: voice[character.name] ?? "am_puck",
    color: color[character.name],
    // The owner's primary pick when there is one; otherwise the newest candidate, used only as a look anchor.
    referenceImagePath: character.mediaAssets[0]?.localPath ?? undefined,
  }));
}

async function main() {
  const preset = process.argv[2] ?? "story";
  if (process.env.CREATIVE_SKIP_PREFLIGHT !== "true") await preflight();
  const channel = await prisma.channelProfile.findFirst({ orderBy: { createdAt: "asc" } });
  if (!channel) throw new Error("No channel profile exists.");
  let input: ProduceInput;
  if (preset === "story") {
    input = {
      channelId: channel.id,
      styleId: "story-thriller",
      label: "Showcase: high-retention story",
      topic: "A night-shift radio operator hears a faint distress call during a citywide blackout",
      brief: "Original fiction. One protagonist, one night, a ticking clock, a clever non-violent solution, a warm ending. No real places or brands.",
    };
  } else if (preset === "curiosity") {
    input = {
      channelId: channel.id,
      styleId: "curiosity-explainer",
      label: "Showcase: curiosity explainer",
      topic: "Why the sky is blue but sunsets are red, and why Mars does the opposite",
      brief: "Start from the Mars sunset surprise. Explain with one vivid comparison. Use only the listed facts.",
      facts: SKY_FACTS,
    };
  } else if (preset === "random-rooms") {
    const cast = await randomRoomsCast();
    if (cast.length < 2) throw new Error("Rex and Glitch were not found.");
    input = {
      channelId: channel.id,
      styleId: "comedy-sketch",
      label: "Showcase: Random Rooms comedy",
      topic: "Rex tries to make the perfect cup of tea while Glitch 'helps' by optimizing everything",
      brief: "Original Random Rooms comedy. Rex is the straight man, Glitch is confidently wrong. Short punchy dialogue, a silent reaction beat, a payoff that flips the setup, one tag line. Family friendly.",
      cast,
      watermark: "Animatic: still frames, no lip sync",
    };
  } else if (preset === "custom") {
    const styleId = process.argv[3] as ProduceInput["styleId"];
    const topic = process.argv[4];
    if (!styleId || !topic) throw new Error("Usage: produce-creative.ts custom <style> <topic> [direction]");
    input = { channelId: channel.id, styleId, topic, brief: process.argv[5], label: "Creative workflow" };
  } else {
    throw new Error(`Unknown preset ${preset}.`);
  }
  const result = await produceCreativeVideo({ ...input, log: (event) => console.log(JSON.stringify(event)) });
  console.log(JSON.stringify({ step: "summary", projectId: result.project.id, output: result.outputPath, creativePass: result.gate.pass, overall: result.gate.overall, technicalPass: result.measured.passed, scores: Object.fromEntries(result.gate.results.map((item) => [item.criterion, item.score])) }));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

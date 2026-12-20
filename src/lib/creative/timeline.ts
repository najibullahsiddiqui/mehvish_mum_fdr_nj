import { validateEdl, type EditDecisionList, MUSIC_MOODS, GRADES } from "@/lib/edit/edl";
import type { StoryboardShot } from "@/lib/creative/storyboard";
import type { BeatRole, ContentStyle, Emotion } from "@/lib/creative/styles";

/**
 * Turns voiced beats and a storyboard into an edit decision list: where each line lands, how long each
 * shot holds, which cuts become styled transitions, and where music moods and sound effects change.
 * Pure: the same inputs always give the same edit, so the EDL is the record of every decision.
 */

export type VoicedBeat = { role: BeatRole; emotion: Emotion; voicePath: string; spokenSec: number; speaker?: string };
/**
 * imagePath is the full picture. A parallax shot also has backgroundPath (the subject removed and
 * filled) and foregroundPath (the cutout). Only a clip that draws both may use the background plate:
 * on its own the plate shows a hole where the subject was.
 */
export type ShotAsset = { shotId: string; imagePath: string; backgroundPath?: string; foregroundPath?: string };

/** Silence before a beat's line: a breath normally, a held beat before the turns that matter. */
export function gapBefore(role: BeatRole, style: ContentStyle) {
  if (style.id === "comedy-sketch") {
    if (role === "turn") return 0.5; // the reaction lands after a beat of silence
    if (role === "payoff") return 0.45;
    if (role === "button") return 0.55;
    return 0.2;
  }
  if (role === "stakes") return 0.35;
  if (role === "turn") return 0.4;
  if (role === "payoff") return 0.6;
  return 0.2;
}

const MOOD_FOR: Record<Emotion, (typeof MUSIC_MOODS)[number]> = {
  intrigue: "intrigue",
  tension: "tension",
  urgency: "urgency",
  wonder: "wonder",
  relief: "warmth",
  humor: "playful",
  warmth: "warmth",
};

export function gradeFor(style: ContentStyle, palette: string): (typeof GRADES)[number] {
  if (style.id === "comedy-sketch") return "vivid";
  const text = palette.toLowerCase();
  if (/night|dark|blue|moon|navy|storm|black|grey|gray|cold|ice/.test(text)) return "cool-night";
  if (/gold|amber|orange|warm|sun|red|brown|candle/.test(text)) return "warm-gold";
  return "teal-orange";
}

export type PlannedClip = { shot: StoryboardShot; startSec: number; durationSec: number; segment: "main" | "tight" };

export type Timeline = {
  beats: Array<VoicedBeat & { voiceStartSec: number; voiceEndSec: number; windowStartSec: number; windowEndSec: number }>;
  clips: PlannedClip[];
  totalSec: number;
};

/**
 * Lays the beats end to end with emotional gaps, then gives each beat's window to its shots by weight.
 * A shot longer than maxShotSec is split into its framing plus a tighter reframe of the same picture
 * (opposite camera direction), so long lines still cut. Shots never fall under minShotSec.
 */
export function planTimeline(input: { beats: VoicedBeat[]; shots: StoryboardShot[]; style: ContentStyle; leadSec?: number; tailSec?: number; maxShotSec?: number }): Timeline {
  const lead = input.leadSec ?? 0.15;
  const tail = input.tailSec ?? 1.4;
  const maxShot = input.maxShotSec ?? input.style.editing.maxShotSec;
  const beats: Timeline["beats"] = [];
  let cursor = lead;
  input.beats.forEach((beat, index) => {
    if (index > 0) cursor += gapBefore(beat.role, input.style);
    beats.push({ ...beat, voiceStartSec: cursor, voiceEndSec: cursor + beat.spokenSec, windowStartSec: 0, windowEndSec: 0 });
    cursor += beat.spokenSec;
  });
  const totalSec = cursor + tail;
  beats.forEach((beat, index) => {
    // A beat's pictures start with its line (the hook's at zero) and run until the next line starts.
    beat.windowStartSec = index === 0 ? 0 : beat.voiceStartSec - Math.min(0.12, gapBefore(beat.role, input.style));
    beat.windowEndSec = index + 1 < beats.length ? beats[index + 1]!.voiceStartSec - Math.min(0.12, gapBefore(beats[index + 1]!.role, input.style)) : totalSec;
  });

  const clips: PlannedClip[] = [];
  beats.forEach((beat, beatIndex) => {
    let shots = input.shots.filter((shot) => shot.beatIndex === beatIndex);
    const window = beat.windowEndSec - beat.windowStartSec;
    // Drop extra shots that would be too short to read.
    while (shots.length > 1 && window * Math.min(...shots.map((shot) => shot.weight / shots.reduce((sum, item) => sum + item.weight, 0))) < input.style.editing.minShotSec) {
      shots = shots.slice(0, -1);
    }
    const totalWeight = shots.reduce((sum, shot) => sum + shot.weight, 0) || 1;
    let start = beat.windowStartSec;
    shots.forEach((shot, index) => {
      const duration = index === shots.length - 1 ? beat.windowEndSec - start : (window * shot.weight) / totalWeight;
      if (duration > maxShot && duration / 2 >= input.style.editing.minShotSec) {
        const first = duration * 0.55;
        clips.push({ shot, startSec: start, durationSec: first, segment: "main" });
        clips.push({ shot, startSec: start + first, durationSec: duration - first, segment: "tight" });
      } else {
        clips.push({ shot, startSec: start, durationSec: duration, segment: "main" });
      }
      start += duration;
    });
  });
  return { beats, clips, totalSec };
}

const OPPOSITE: Record<string, StoryboardShot["camera"]> = { "pan-left": "pan-right", "pan-right": "pan-left", "push-in": "pull-out", "pull-out": "push-in", rise: "push-in", shake: "push-in", "snap-zoom": "push-in", static: "push-in" };

function transitionInto(previous: PlannedClip | undefined, clip: PlannedClip, style: ContentStyle) {
  if (!previous || previous.shot.beatIndex === clip.shot.beatIndex) return null;
  if (clip.shot.beatRole === "payoff") return { style: "zoom-in" as const, durationSec: 0.3 };
  if (style.id === "comedy-sketch") return null; // comedy cuts hard: timing lives in the cut
  if (clip.shot.emotion === "wonder" || clip.shot.emotion === "relief" || clip.shot.emotion === "warmth") return { style: "dissolve" as const, durationSec: 0.35 };
  if (clip.shot.emotion === "urgency") return { style: "slide-left" as const, durationSec: 0.25 };
  return null;
}

export function buildCreativeEdl(input: {
  timeline: Timeline;
  assets: ShotAsset[];
  style: ContentStyle;
  palette: string;
  width: number;
  height: number;
  captionsAssPath: string;
  captionTiming: "measured" | "approximate";
  watermark?: string;
}): { edl: EditDecisionList; sfx: Array<{ kind: string; atSec: number }>; transitions: Array<{ atSec: number; style: string }>; moods: Array<{ atSec: number; mood: string }> } {
  const { timeline, style } = input;
  const asset = new Map(input.assets.map((item) => [item.shotId, item]));
  const video: EditDecisionList["video"] = [];
  const transitions: EditDecisionList["transitions"] = [];
  const sfx: EditDecisionList["sfx"] = [{ kind: "impact", atSec: 0.05, gainDb: -16 }];
  const transitionLog: Array<{ atSec: number; style: string }> = [];

  timeline.clips.forEach((clip, index) => {
    const next = timeline.clips[index + 1];
    const into = transitionInto(timeline.clips[index - 1], clip, style);
    const outOf = next ? transitionInto(clip, next, style) : null;
    const source = asset.get(clip.shot.id);
    if (!source) throw new Error(`No picture for shot ${clip.shot.id}.`);
    const parallax = Boolean(source.foregroundPath && source.backgroundPath && clip.segment === "main");
    const camera = clip.segment === "tight" ? OPPOSITE[clip.shot.camera] ?? "push-in" : clip.shot.camera;
    const zoom = clip.segment === "tight" ? { zoomFrom: 1.16, zoomTo: 1.26 } : { zoomFrom: 1, zoomTo: clip.shot.type === "insert" || clip.shot.type === "close" ? 1.14 : 1.1 };
    video.push({
      id: `${clip.shot.id}${clip.segment === "tight" ? "t" : ""}`,
      assetPath: parallax ? source.backgroundPath! : source.imagePath,
      kind: "image",
      inSec: 0,
      // A crossfade into the next clip overlaps this one, so it runs that much longer and the next starts on time.
      durationSec: Math.round((clip.durationSec + (outOf?.durationSec ?? 0)) * 1000) / 1000,
      motion: { kenBurns: zoom, camera, ...(index === 0 ? { punchZoom: { atSec: 0, scale: 1.12 } } : {}) },
      rights: "ai-generated",
      ...(parallax ? { layers: { foregroundPath: source.foregroundPath! } } : {}),
    });
    if (into && index > 0) {
      transitions.push({ atClipIndex: index, kind: "crossfade", durationSec: into.durationSec, style: into.style });
      transitionLog.push({ atSec: clip.startSec, style: into.style });
      if (into.style === "slide-left" || into.style === "zoom-in") sfx.push({ kind: "whoosh", atSec: Math.max(0, clip.startSec), gainDb: -19 });
    }
    if (style.id === "comedy-sketch" && clip.shot.type === "reaction" && clip.segment === "main") sfx.push({ kind: "pop", atSec: clip.startSec + 0.05, gainDb: -16 });
  });

  const stakes = timeline.beats.find((beat) => beat.role === "stakes");
  if (stakes) sfx.push({ kind: "boom", atSec: Math.max(0, stakes.voiceStartSec - 0.05), gainDb: -15 });
  const payoff = timeline.beats.find((beat) => beat.role === "payoff");
  if (payoff) sfx.push({ kind: "riser", atSec: Math.max(1.6, payoff.voiceStartSec - 0.05), gainDb: -21 });

  const moods = timeline.beats
    .map((beat) => ({ atSec: Math.max(0, beat.windowStartSec), mood: MOOD_FOR[beat.emotion] }))
    .filter((mood, index, list) => index === 0 || mood.mood !== list[index - 1]!.mood);

  const edl = validateEdl({
    version: 1,
    templateId: `creative-${style.id}-v1`,
    width: input.width,
    height: input.height,
    fps: 30,
    platform: "shorts",
    video,
    voices: timeline.beats.map((beat) => ({ path: beat.voicePath, startSec: Math.round(beat.voiceStartSec * 1000) / 1000 })),
    music: { source: "procedural", gainDb: style.music.gainDb, duckUnderVoiceDb: 10, moods },
    sfx,
    progressBar: true,
    look: { grade: gradeFor(style, input.palette), vignette: style.id !== "comedy-sketch", grain: style.id === "story-thriller" ? 5 : 0 },
    ...(input.watermark ? { watermark: input.watermark } : {}),
    captions: { assPath: input.captionsAssPath, timing: input.captionTiming, safeZone: { marginBottomPercent: 20, marginRightPercent: 12 } },
    transitions,
    loudness: { targetLUFS: -14, truePeakDb: -1.5 },
  });
  return { edl, sfx: sfx.map(({ kind, atSec }) => ({ kind, atSec })), transitions: transitionLog, moods };
}

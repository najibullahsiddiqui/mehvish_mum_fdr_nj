import { CAMERA_MOVES, validateEdl, type EditDecisionList } from "@/lib/edit/edl";
import type { TransitionStyle } from "@/lib/edit/live";
import { sceneDurationForSpeech } from "@/lib/render/audio-trim";

/**
 * Editing decisions for a narrated story, made once and recorded as an EDL:
 * the hook opens on a punch-in with an impact hit, scenes overlap by a short crossfade, the camera
 * move changes every scene, energetic slide transitions carry a whoosh, an original music bed sits
 * under the voice, and shorts get a progress bar. Each voice line starts just after its scene
 * begins and ends before the next crossfade starts, so words are never covered by a transition.
 */
export const STORY_EDIT = {
  crossfadeSec: 0.3,
  /** Voice start after the clip starts. The hook speaks almost at once. */
  hookVoiceLeadSec: 0.1,
  voiceLeadSec: 0.15,
  /** Breathing room after the last line. */
  outroTailSec: 0.6,
  hookPunchScale: 1.12,
  musicGainDb: -20,
  musicDuckDb: 10,
  whooshGainDb: -22,
  impactGainDb: -12,
  /** Longest a single framing of a still holds before cutting to a tighter or wider one. */
  maxShotSec: 6.5,
} as const;

/** Camera after the hook. Changing direction every scene keeps a run of stills from feeling static. */
const CAMERA_CYCLE: Array<(typeof CAMERA_MOVES)[number]> = ["pan-right", "pull-out", "pan-left", "push-in"];

export type StorySceneInput = {
  assetPath: string;
  kind: "image" | "video";
  rights: "original" | "ai-generated" | "licensed";
  licenseId?: string;
  title?: string;
  /** Leave out for a shot with no line; spokenSec is then how long the shot holds. */
  voicePath?: string;
  spokenSec: number;
};

export type StoryEdl = {
  edl: EditDecisionList;
  scenes: Array<{ clipStartSec: number; voiceStartSec: number; durationSec: number }>;
};

export function transitionStyleFor(index: number, count: number): TransitionStyle {
  if (index === 1) return "slide-up";
  if (index === count - 1) return "dissolve";
  return index % 2 === 0 ? "slide-left" : "dissolve";
}

export function buildStoryEdl(input: {
  templateId: string;
  width: number;
  height: number;
  platform: "shorts" | "reels" | "long";
  scenes: StorySceneInput[];
  captions: { assPath?: string; srtPath?: string; timing: "measured" | "approximate" };
  music?: "procedural" | null;
  fps?: number;
  watermark?: string;
}): StoryEdl {
  const fps = input.fps ?? 30;
  const xf = STORY_EDIT.crossfadeSec;
  const count = input.scenes.length;
  const timings: StoryEdl["scenes"] = [];
  const video: EditDecisionList["video"] = [];
  const transitions: EditDecisionList["transitions"] = [];
  const sceneFirstClip: number[] = [];
  let cursor = 0;
  input.scenes.forEach((scene, index) => {
    const last = index === count - 1;
    const lead = index === 0 ? STORY_EDIT.hookVoiceLeadSec : STORY_EDIT.voiceLeadSec;
    const after = last ? STORY_EDIT.outroTailSec : xf;
    const durationSec = sceneDurationForSpeech(lead + scene.spokenSec + after, fps);
    if (index > 0) cursor -= xf;
    timings.push({ clipStartSec: round(cursor), voiceStartSec: round(cursor + lead), durationSec });
    cursor += durationSec;
    const camera = index === 0 ? "push-in" : last ? "pull-out" : CAMERA_CYCLE[(index - 1) % CAMERA_CYCLE.length]!;
    if (index > 0) {
      transitions.push({ atClipIndex: video.length, kind: "crossfade", durationSec: xf, style: transitionStyleFor(index, count) });
    }
    sceneFirstClip.push(video.length);
    // A long still is cut into wide and tight framings of the same picture, so no shot outstays its welcome.
    const segments = scene.kind === "image" ? splitFrames(Math.round(durationSec * fps), Math.ceil(durationSec / STORY_EDIT.maxShotSec)) : [Math.round(durationSec * fps)];
    segments.forEach((frames, segment) => {
      if (segment > 0) transitions.push({ atClipIndex: video.length, kind: "cut", durationSec: 0 });
      const tight = segment % 2 === 1;
      video.push({
        id: segments.length > 1 ? `scene-${index + 1}-${segment + 1}` : `scene-${index + 1}`,
        assetPath: scene.assetPath,
        kind: scene.kind,
        inSec: 0,
        durationSec: segments.length > 1 ? frames / fps : durationSec,
        title: segment === 0 ? scene.title : undefined,
        rights: scene.rights,
        licenseId: scene.licenseId,
        motion: {
          kenBurns: tight ? { zoomFrom: 1.3, zoomTo: 1.38 } : { zoomFrom: 1, zoomTo: 1.1 },
          // The tight framing pans against the wide one before it, so the cut reads as a new angle.
          camera: segment === 0 ? camera : tight ? (camera === "pan-right" ? "pan-left" : "pan-right") : "push-in",
          ...(index === 0 && segment === 0 ? { punchZoom: { atSec: 0, scale: STORY_EDIT.hookPunchScale } } : {}),
        },
      });
    });
  });
  const sfx: EditDecisionList["sfx"] = [{ kind: "impact", atSec: 0, gainDb: STORY_EDIT.impactGainDb }];
  for (const transition of transitions) {
    if (transition.kind === "crossfade" && transition.style !== "dissolve") {
      const sceneIndex = sceneFirstClip.indexOf(transition.atClipIndex);
      sfx.push({ kind: "whoosh", atSec: round(timings[sceneIndex]!.clipStartSec + xf / 2), gainDb: STORY_EDIT.whooshGainDb });
    }
  }
  const edl = validateEdl({
    version: 1,
    templateId: input.templateId,
    width: input.width,
    height: input.height,
    fps,
    platform: input.platform,
    video,
    voices: input.scenes.flatMap((scene, index) => (scene.voicePath ? [{ path: scene.voicePath, startSec: timings[index]!.voiceStartSec }] : [])),
    music: input.music === null ? undefined : { source: "procedural", gainDb: STORY_EDIT.musicGainDb, duckUnderVoiceDb: STORY_EDIT.musicDuckDb },
    sfx,
    progressBar: input.platform !== "long",
    watermark: input.watermark,
    captions: {
      assPath: input.captions.assPath,
      srtPath: input.captions.srtPath,
      timing: input.captions.timing,
      safeZone: { marginBottomPercent: 20, marginRightPercent: 12 },
    },
    transitions,
    loudness: { targetLUFS: -14, truePeakDb: -1.5 },
  });
  return { edl, scenes: timings };
}

/** Splits a frame count into nearly equal whole-frame parts. */
function splitFrames(frames: number, parts: number) {
  const count = Math.max(1, parts);
  const base = Math.floor(frames / count);
  return Array.from({ length: count }, (_, index) => (index === count - 1 ? frames - base * (count - 1) : base));
}

function round(value: number) {
  return Math.round(value * 1000) / 1000;
}

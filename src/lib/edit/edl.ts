import { z } from "zod";

/** Camera move over a still picture. Camera motion over one image, never image-to-video. */
export const CAMERA_MOVES = ["push-in", "pull-out", "pan-left", "pan-right", "static", "rise", "shake", "snap-zoom"] as const;
export const SFX_KINDS = ["whoosh", "impact", "riser", "boom", "pop"] as const;
export const MUSIC_MOODS = ["intrigue", "tension", "urgency", "wonder", "warmth", "playful"] as const;
export const GRADES = ["neutral", "cool-night", "warm-gold", "teal-orange", "vivid"] as const;
export const TRANSITION_STYLES = ["dissolve", "slide-up", "slide-left", "zoom-in"] as const;

export const motionSchema = z.object({
  kenBurns: z
    .object({
      zoomFrom: z.number().min(1).max(2).default(1),
      zoomTo: z.number().min(1).max(2).default(1.08),
    })
    .optional(),
  camera: z.enum(CAMERA_MOVES).optional(),
  /** Punch-in that settles back over about a third of a second, starting at atSec inside the clip. */
  punchZoom: z.object({ atSec: z.number().min(0), scale: z.number().min(1).max(1.3) }).optional(),
});

export const clipSchema = z.object({
  id: z.string(),
  assetPath: z.string(),
  /** image: a still picture the executor moves with the camera. video: an already moving clip. */
  kind: z.enum(["video", "image"]).default("video"),
  inSec: z.number().min(0).default(0),
  outSec: z.number().positive().optional(),
  durationSec: z.number().positive(),
  motion: motionSchema.optional(),
  /** On-screen title that fades in at the top of the clip. */
  title: z.string().max(80).optional(),
  /**
   * Parallax: assetPath is the background plate and foregroundPath a full-frame cutout with alpha.
   * The foreground moves more than the background, which reads as depth. Still camera motion, not video.
   */
  layers: z.object({ foregroundPath: z.string() }).optional(),
  licenseId: z.string().optional(),
  rights: z.enum(["original", "licensed", "ai-generated"]).default("original"),
});

export const sfxSchema = z.object({
  kind: z.enum(SFX_KINDS),
  atSec: z.number().min(0),
  gainDb: z.number().max(0).default(-18),
});

export const overlaySchema = z.object({
  id: z.string(),
  assetPath: z.string(),
  startSec: z.number().min(0),
  durationSec: z.number().positive(),
  x: z.number().default(0),
  y: z.number().default(0),
});

export const edlSchema = z.object({
  version: z.literal(1),
  templateId: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  fps: z.number().int().positive().default(30),
  platform: z.enum(["shorts", "reels", "long"]).default("shorts"),
  video: z.array(clipSchema).min(1),
  /** Single voice track starting at zero. Kept for older EDLs; new EDLs place each line in voices. */
  voice: z
    .object({
      path: z.string(),
      licenseId: z.string().optional(),
    })
    .optional(),
  /** Voice lines placed on the output timeline. */
  voices: z.array(z.object({ path: z.string(), startSec: z.number().min(0) })).default([]),
  music: z
    .object({
      /** A music file. Leave out with source procedural for the built-in original pad. */
      path: z.string().optional(),
      source: z.enum(["file", "procedural"]).default("file"),
      gainDb: z.number().default(-18),
      duckUnderVoiceDb: z.number().default(8),
      /** Procedural bed only: the mood from each time on, so the music follows the story's beats. */
      moods: z.array(z.object({ atSec: z.number().min(0), mood: z.enum(MUSIC_MOODS) })).optional(),
      licenseId: z.string().optional(),
    })
    .optional(),
  sfx: z.array(sfxSchema).default([]),
  progressBar: z.boolean().default(false),
  /** One colour grade over every shot so the pictures read as one film. */
  look: z.object({ grade: z.enum(GRADES).default("neutral"), vignette: z.boolean().default(false), grain: z.number().min(0).max(20).default(0) }).optional(),
  /** Small persistent label, for review drafts that must never pass as a final. */
  watermark: z.string().max(60).optional(),
  captions: z.object({
    assPath: z.string().optional(),
    /** Plain subtitles burned when no styled captions could be built. */
    srtPath: z.string().optional(),
    timing: z.enum(["measured", "approximate"]).default("approximate"),
    safeZone: z.object({
      marginBottomPercent: z.number().default(20),
      marginRightPercent: z.number().default(12),
    }),
  }),
  /** atClipIndex names the incoming clip. A missing entry means a hard cut. */
  transitions: z
    .array(
      z.object({
        atClipIndex: z.number().int().min(0),
        kind: z.enum(["cut", "crossfade"]),
        durationSec: z.number().max(0.4).default(0),
        /** Look of a crossfade. Dissolve when left out. */
        style: z.enum(TRANSITION_STYLES).optional(),
      }),
    )
    .default([]),
  loudness: z.object({ targetLUFS: z.number().default(-14), truePeakDb: z.number().default(-1) }),
});

export type EditDecisionList = z.infer<typeof edlSchema>;
export type EdlClip = EditDecisionList["video"][number];

/** Crossfade length into clip index, or 0 for a cut. */
export function transitionInto(edl: Pick<EditDecisionList, "transitions">, clipIndex: number) {
  const t = edl.transitions.find((item) => item.atClipIndex === clipIndex);
  return t && t.kind === "crossfade" ? t.durationSec : 0;
}

export function transitionStyleInto(edl: Pick<EditDecisionList, "transitions">, clipIndex: number) {
  return edl.transitions.find((item) => item.atClipIndex === clipIndex)?.style ?? "dissolve";
}

/** Output start of each clip. A crossfade overlaps the incoming clip with the end of the previous one. */
export function clipStartsSec(edl: Pick<EditDecisionList, "video" | "transitions">) {
  const starts: number[] = [];
  let cursor = 0;
  edl.video.forEach((clip, index) => {
    if (index > 0) cursor -= transitionInto(edl, index);
    starts.push(cursor);
    cursor += clip.durationSec;
  });
  return starts;
}

export function edlDurationSec(edl: Pick<EditDecisionList, "video" | "transitions">) {
  const starts = clipStartsSec(edl);
  const last = edl.video.length - 1;
  return starts[last]! + edl.video[last]!.durationSec;
}

export function validateEdl(raw: unknown) {
  const edl = edlSchema.parse(raw);
  for (const clip of edl.video) {
    if (clip.rights === "licensed" && !clip.licenseId) {
      throw new Error(`Clip ${clip.id} is licensed but has no licenseId.`);
    }
  }
  const crossfades = edl.transitions.filter((t) => t.kind === "crossfade");
  for (const t of crossfades) {
    if (t.durationSec > 0.4) throw new Error("Crossfade duration exceeds 0.4s cap.");
    if (t.atClipIndex < 1 || t.atClipIndex >= edl.video.length) throw new Error(`Crossfade into clip ${t.atClipIndex} has no previous clip.`);
    const before = edl.video[t.atClipIndex - 1]!;
    const after = edl.video[t.atClipIndex]!;
    if (t.durationSec >= Math.min(before.durationSec, after.durationSec)) {
      throw new Error(`Crossfade into clip ${t.atClipIndex} is longer than a clip it joins.`);
    }
  }
  if (edl.music?.source === "file" && edl.music.path === undefined) {
    throw new Error("Music from a file needs a path.");
  }
  const total = edlDurationSec(edl);
  for (const voice of edl.voices) {
    if (voice.startSec >= total) throw new Error(`Voice ${voice.path} starts after the timeline ends.`);
  }
  for (const effect of edl.sfx) {
    if (effect.atSec >= total) throw new Error(`Sound effect at ${effect.atSec}s is after the timeline ends.`);
  }
  return edl;
}

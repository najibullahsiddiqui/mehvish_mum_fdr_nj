import { z } from "zod";

export const motionSchema = z.object({
  kenBurns: z
    .object({
      zoomFrom: z.number().min(1).max(2).default(1),
      zoomTo: z.number().min(1).max(2).default(1.08),
    })
    .optional(),
  punchZoom: z.object({ atSec: z.number().min(0), scale: z.number().min(1).max(1.3) }).optional(),
});

export const clipSchema = z.object({
  id: z.string(),
  assetPath: z.string(),
  kind: z.enum(["video", "image"]).default("video"),
  inSec: z.number().min(0).default(0),
  outSec: z.number().positive().optional(),
  durationSec: z.number().positive(),
  motion: motionSchema.optional(),
  licenseId: z.string().optional(),
  rights: z.enum(["original", "licensed"]).default("original"),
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
  overlays: z.array(overlaySchema).default([]),
  voice: z
    .object({
      path: z.string(),
      licenseId: z.string().optional(),
    })
    .optional(),
  music: z
    .object({
      path: z.string().optional(),
      gainDb: z.number().default(-18),
      duckUnderVoiceDb: z.number().default(8),
    })
    .optional(),
  sfx: z
    .array(
      z.object({
        path: z.string(),
        startSec: z.number().min(0),
        gainDb: z.number().default(-12),
      }),
    )
    .default([]),
  captions: z.object({
    assPath: z.string().optional(),
    timing: z.enum(["measured", "approximate"]).default("approximate"),
    safeZone: z.object({
      marginBottomPercent: z.number().default(20),
      marginRightPercent: z.number().default(12),
    }),
  }),
  transitions: z
    .array(
      z.object({
        atClipIndex: z.number().int().min(0),
        kind: z.enum(["cut", "crossfade"]),
        durationSec: z.number().max(0.4).default(0),
      }),
    )
    .default([]),
  plannedHolds: z
    .array(z.object({ startSec: z.number().min(0), durationSec: z.number().positive(), reason: z.string() }))
    .default([]),
  loudness: z.object({ targetLUFS: z.number().default(-14), truePeakDb: z.number().default(-1) }),
});

export type EditDecisionList = z.infer<typeof edlSchema>;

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
  }
  return edl;
}

export function edlDurationSec(edl: EditDecisionList) {
  return edl.video.reduce((sum, clip) => sum + clip.durationSec, 0);
}

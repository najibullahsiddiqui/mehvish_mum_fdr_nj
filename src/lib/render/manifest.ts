import { z } from "zod";

const provenanceSourceSchema = z.object({
  role: z.enum(["video", "voice", "caption", "thumbnail"]),
  path: z.string().min(1),
  checksum: z.string().min(1),
  rights: z.literal("original"),
});

export const renderManifestSchema = z.object({
  kind: z.literal("render-manifest"),
  format: z.enum(["short", "long"]),
  aspectRatio: z.enum(["9:16", "16:9"]),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  durationMs: z.number().int().nonnegative(),
  engine: z.enum(["standard", "cinematic"]),
  provider: z.literal("local-ffmpeg"),
  output: z.object({
    path: z.string().min(1),
    checksum: z.string().min(1),
    mimeType: z.literal("video/mp4"),
  }),
  thumbnail: z
    .object({
      path: z.string().min(1),
      checksum: z.string().min(1),
      mimeType: z.literal("image/jpeg"),
    })
    .nullable(),
  chapters: z.array(
    z.object({
      startMs: z.number().int().nonnegative(),
      title: z.string().min(1),
    }),
  ),
  provenance: z.object({
    rights: z.literal("original"),
    generatedAt: z.string().min(1),
    ffmpeg: z.string().min(1),
    sources: z.array(provenanceSourceSchema).min(1),
  }),
});

export type RenderManifest = z.infer<typeof renderManifestSchema>;

export function buildRenderManifest(input: RenderManifest): RenderManifest {
  return renderManifestSchema.parse(input);
}

import { z } from "zod";

/** A locally generated AI picture. Recorded so it is never presented as camera footage or stock. */
const generatorSchema = z.object({
  provider: z.literal("openvino-local"),
  model: z.string().min(1),
  license: z.string().min(1),
  device: z.string().min(1),
  seed: z.number().int(),
  steps: z.number().int().positive(),
  prompt: z.string().min(1),
});

const provenanceSourceSchema = z.object({
  role: z.enum(["video", "voice", "caption", "thumbnail", "image"]),
  path: z.string().min(1),
  checksum: z.string().min(1),
  rights: z.enum(["original", "ai-generated"]),
  generator: generatorSchema.optional(),
}).refine((source) => (source.rights === "ai-generated") === Boolean(source.generator), {
  message: "AI-generated sources must name their generator, and only they may.",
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
  /** The edit decision list that produced this render. */
  edit: z
    .object({
      edlId: z.string().min(1),
      edlVersion: z.number().int().positive(),
      edlPath: z.string().min(1),
      edlChecksum: z.string().min(1),
      templateId: z.string().min(1),
      applied: z.array(z.string()),
    })
    .optional(),
  provenance: z.object({
    rights: z.literal("original"),
    generatedAt: z.string().min(1),
    ffmpeg: z.string().min(1),
    /** True when any source picture or clip was made by a generative model. */
    syntheticMedia: z.boolean().optional(),
    sources: z.array(provenanceSourceSchema).min(1),
  }),
});

export type RenderManifest = z.infer<typeof renderManifestSchema>;

export function buildRenderManifest(input: RenderManifest): RenderManifest {
  return renderManifestSchema.parse(input);
}

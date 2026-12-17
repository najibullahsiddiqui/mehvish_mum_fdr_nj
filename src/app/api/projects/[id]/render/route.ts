import { jsonOk, parseBody, routeError } from "@/lib/api";
import { renderStandardProject } from "@/lib/production/standard-render";
import { z } from "zod";

const schema = z.object({
  channelId: z.string().trim().min(1),
  format: z.enum(["short", "long"]).default("short"),
  durationSec: z.number().int().min(4).max(300).optional(),
}).strict();

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const input = await parseBody(request, schema);
    const result = await renderStandardProject({
      projectId: id,
      channelId: input.channelId,
      format: input.format,
      durationSec: input.durationSec,
    });
    return jsonOk({
      id: result.render.id,
      revisionId: result.render.revisionId,
      format: result.render.format,
      checksum: result.render.checksum,
      durationMs: result.render.durationMs,
      width: result.render.width,
      height: result.render.height,
      voiceSource: result.voiceSource,
      outputPath: result.render.outputPath,
    }, "Local render saved.");
  } catch (error) {
    return routeError(error);
  }
}

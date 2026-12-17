import { readFile } from "node:fs/promises";
import { jsonOk, parseBody, routeError } from "@/lib/api";
import { createExportHandoff, markManualUpload, type ExportPlacement } from "@/lib/export/handoff";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const createSchema = z.object({
  channelId: z.string().trim().min(1),
  placement: z.enum(["instagram_reels", "youtube_shorts", "youtube_longform"]),
}).strict();

const markSchema = z.object({
  channelId: z.string().trim().min(1),
  handoffId: z.string().trim().min(1),
  publishedUrl: z.string().trim().url().nullable().optional(),
}).strict();

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const url = new URL(request.url);
    const channelId = url.searchParams.get("channelId")?.trim() ?? "";
    const download = url.searchParams.get("download") === "1";
    const handoffId = url.searchParams.get("handoffId")?.trim() ?? "";
    if (!channelId) return routeError(new Error("Channel is required."));

    if (download && handoffId) {
      const handoff = await prisma.exportHandoff.findFirst({ where: { id: handoffId, channelId, projectId: id } });
      if (!handoff?.zipPath) return routeError(new Error("Export package not found."));
      const bytes = await readFile(handoff.zipPath);
      return new Response(bytes, {
        headers: {
          "content-type": "application/zip",
          "content-disposition": `attachment; filename="${handoff.placement}-${handoff.revisionId}.zip"`,
        },
      });
    }

    const rows = await prisma.exportHandoff.findMany({
      where: { channelId, projectId: id },
      orderBy: { createdAt: "desc" },
    });
    return jsonOk(rows);
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await request.clone().json().catch(() => null) as { action?: string } | null;
    if (body?.action === "mark-uploaded") {
      const input = markSchema.parse(body);
      return jsonOk(await markManualUpload({
        channelId: input.channelId,
        handoffId: input.handoffId,
        publishedUrl: input.publishedUrl,
      }), "Marked as manually uploaded.");
    }
    const input = createSchema.parse(await parseBody(request, createSchema));
    const handoff = await createExportHandoff({
      channelId: input.channelId,
      projectId: id,
      placement: input.placement as ExportPlacement,
    });
    return jsonOk(handoff, "Export package created. Nothing was published.");
  } catch (error) {
    return routeError(error);
  }
}

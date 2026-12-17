import { z } from "zod";
import { HttpError, jsonOk, parseBody, routeError } from "@/lib/api";
import { assertSameChannel, requestedChannelId } from "@/lib/channels/registry";
import { prisma } from "@/lib/prisma";
import { projectInclude } from "@/lib/project-query";
import { decideProjectStatus } from "@/lib/quality/decision";
import { serializeProject } from "@/lib/serializers";
import { projectUpdateSchema } from "@/lib/validation";

const projectStatusSchema = projectUpdateSchema.extend({
  quality: z.unknown().optional(),
});

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await parseBody(request, projectStatusSchema);
    const { quality, ...data } = body;
    const existing = await prisma.videoProject.findUnique({ where: { id }, select: { channelId: true } });
    if (!existing) throw new HttpError("Not found.", 404);
    assertSameChannel(existing.channelId, requestedChannelId(request));

    const decision = decideProjectStatus({ status: data.status, quality });
    if (!decision.apply) {
      throw new HttpError(decision.failures.map((failure) => failure.message).join(" "), 422);
    }

    const project = await prisma.videoProject.update({
      where: { id },
      data,
      include: projectInclude,
    });

    return jsonOk(serializeProject(project), "Project updated.");
  } catch (error) {
    return routeError(error);
  }
}

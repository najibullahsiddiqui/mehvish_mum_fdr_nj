import { HttpError, jsonOk, parseBody, routeError } from "@/lib/api";
import { assertSameChannel, requestedChannelId } from "@/lib/channels/registry";
import { prisma } from "@/lib/prisma";
import { projectInclude } from "@/lib/project-query";
import { decideApproval } from "@/lib/quality/decision";
import { latestServerQuality } from "@/lib/quality/verify-media";
import { serializeProject } from "@/lib/serializers";
import { projectUpdateSchema } from "@/lib/validation";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const data = await parseBody(request, projectUpdateSchema);
    const existing = await prisma.videoProject.findUnique({ where: { id }, select: { channelId: true } });
    if (!existing) throw new HttpError("Not found.", 404);
    assertSameChannel(existing.channelId, requestedChannelId(request));

    if (data.status === "uploaded") {
      const stored = await latestServerQuality(id);
      const report = stored?.report && typeof stored.report === "object" ? stored.report as { revisionId?: string; approvedRevisionId?: string } : null;
      const decision = decideApproval(report as never);
      if (!stored?.passed || !decision.approved) {
        throw new HttpError("A server-verified quality report for the current revision is required.", 422);
      }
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

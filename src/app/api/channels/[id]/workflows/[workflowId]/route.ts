import { HttpError, jsonOk, parseBody, routeError } from "@/lib/api";
import { setWorkflowStatus } from "@/lib/workflow/store";
import { z } from "zod";

const actionSchema = z.object({ action: z.enum(["pause", "resume", "cancel", "retry"]) }).strict();
type RouteContext = { params: Promise<{ id: string; workflowId: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id, workflowId } = await context.params;
    const data = await parseBody(request, actionSchema);
    if (data.action === "retry") {
      const { retryProduceWorkflow } = await import("@/lib/workflow/executor");
      const run = await retryProduceWorkflow(id, workflowId);
      return jsonOk(run, "Workflow retried.");
    }
    if (data.action === "cancel") {
      const { prisma } = await import("@/lib/prisma");
      const updated = await prisma.workflowRun.updateMany({
        where: { id: workflowId, channelId: id, status: { in: ["QUEUED", "RUNNING", "PAUSED"] } },
        data: { cancelRequested: true, status: "FAILED", failureReason: "Cancelled by owner.", leaseOwner: null, leaseUntil: null },
      });
      if (updated.count !== 1) throw new HttpError("Workflow cannot be cancelled.", 409);
      const run = await prisma.workflowRun.findUnique({ where: { id: workflowId } });
      return jsonOk(run, "Workflow cancelled.");
    }
    const run = await setWorkflowStatus(id, workflowId, data.action === "pause" ? "PAUSED" : "QUEUED");
    return jsonOk({
      id: run.id,
      channelId: run.channelId,
      kind: run.kind,
      status: run.status,
    }, data.action === "pause" ? "Workflow paused." : "Workflow resumed.");
  } catch (error) {
    return routeError(error);
  }
}

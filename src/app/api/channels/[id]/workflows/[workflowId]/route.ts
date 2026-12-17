import { jsonOk, parseBody, routeError } from "@/lib/api";
import { setWorkflowStatus } from "@/lib/workflow/store";
import { z } from "zod";

const actionSchema = z.object({ action: z.enum(["pause", "resume"]) }).strict();
type RouteContext = { params: Promise<{ id: string; workflowId: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id, workflowId } = await context.params;
    const data = await parseBody(request, actionSchema);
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

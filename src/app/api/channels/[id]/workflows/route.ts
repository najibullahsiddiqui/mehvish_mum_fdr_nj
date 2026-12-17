import { jsonOk, parseBody, routeError } from "@/lib/api";
import { createWorkflow, listWorkflows } from "@/lib/workflow/store";
import { queueProduceWorkflow } from "@/lib/workflow/executor";
import { z } from "zod";

const createSchema = z.object({
  kind: z.string().trim().min(1).max(40),
  projectId: z.string().trim().min(1).optional(),
  mode: z.enum(["manual", "approval", "autonomous"]).optional(),
}).strict();
type RouteContext = { params: Promise<{ id: string }> };

function present(run: { createdAt: Date; updatedAt: Date; leaseUntil: Date | null }) {
  return {
    ...run,
    createdAt: run.createdAt.toISOString(),
    updatedAt: run.updatedAt.toISOString(),
    leaseUntil: run.leaseUntil?.toISOString() ?? null,
  };
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const runs = await listWorkflows(id);
    return jsonOk(runs.map(present));
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const data = await parseBody(request, createSchema);
    const run = data.kind === "produce" && data.projectId
      ? await queueProduceWorkflow(id, data.projectId, data.mode ?? "autonomous")
      : await createWorkflow(id, data.kind);
    return jsonOk(present(run), "Workflow queued.");
  } catch (error) {
    return routeError(error);
  }
}

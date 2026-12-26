import { HttpError, jsonOk, routeError } from "@/lib/api";
import { createExperiment, recordExperimentResult } from "@/lib/analytics/experiments";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id: channelId } = await context.params;
    const experiments = await prisma.contentExperiment.findMany({ where: { channelId }, orderBy: { createdAt: "desc" }, take: 20 });
    return jsonOk({ experiments });
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id: channelId } = await context.params;
    const channel = await prisma.channelProfile.findUnique({ where: { id: channelId } });
    if (!channel) throw new HttpError("Not found.", 404);
    const body = (await request.json()) as {
      action?: "create" | "complete";
      name?: string;
      variable?: string;
      hypothesis?: string;
      id?: string;
      outcome?: string;
    };
    if (body.action === "complete" && body.id && body.outcome) {
      const updated = await recordExperimentResult(body.id, { outcome: body.outcome, interval: null });
      return jsonOk({ experiment: updated, note: "Result stored without claiming statistical certainty." });
    }
    if (!body.name || !body.variable || !body.hypothesis) throw new HttpError("name, variable, and hypothesis are required.", 422);
    const experiment = await createExperiment({
      channelId,
      name: body.name,
      variable: body.variable,
      hypothesis: body.hypothesis,
    });
    return jsonOk({ experiment });
  } catch (error) {
    return routeError(error);
  }
}

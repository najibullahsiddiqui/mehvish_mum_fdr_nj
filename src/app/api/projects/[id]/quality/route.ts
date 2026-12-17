import { jsonOk, parseBody, routeError } from "@/lib/api";
import { approveVerifiedRevision, latestServerQuality, verifyProjectMedia } from "@/lib/quality/verify-media";
import { z } from "zod";

const schema = z.object({
  channelId: z.string().trim().min(1),
  action: z.enum(["verify", "approve"]).default("verify"),
}).strict();

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const channelId = new URL(request.url).searchParams.get("channelId")?.trim() ?? "";
    if (!channelId) return routeError(new Error("Channel is required."));
    const report = await latestServerQuality(id);
    return jsonOk(report);
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const input = await parseBody(request, schema);
    if (input.action === "approve") {
      return jsonOk(await approveVerifiedRevision(id, input.channelId), "Revision approved from server evidence.");
    }
    const verified = await verifyProjectMedia(id, input.channelId);
    return jsonOk({
      passed: verified.evaluation.pass,
      failures: verified.evaluation.pass ? [] : verified.evaluation.failures,
      reportId: verified.report.id,
    }, verified.evaluation.pass ? "Quality verified." : "Quality failed.");
  } catch (error) {
    return routeError(error);
  }
}

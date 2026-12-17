import { jsonOk, parseBody, routeError } from "@/lib/api";
import { listChannelPolicy, rollbackChannelPolicy } from "@/lib/channels/policy-store";
import { policyRollbackSchema } from "@/lib/validation";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const data = await parseBody(request, policyRollbackSchema);
    await rollbackChannelPolicy(id, data.versionId);
    return jsonOk(await listChannelPolicy(id), "Policy rolled back.");
  } catch (error) {
    return routeError(error);
  }
}

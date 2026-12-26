import { z } from "zod";
import { jsonError, jsonOk, parseBody, routeError } from "@/lib/api";
import { approveRender } from "@/lib/explainer/studio";
import { mutationOriginDecision } from "@/lib/http/mutation-origin";

export const dynamic = "force-dynamic";

const schema = z.object({ id: z.string().regex(/^[a-z0-9-]+$/) }).strict();

/** Records the owner's approval of the current render. Approval never publishes anything. */
export async function POST(request: Request) {
  try {
    const decision = mutationOriginDecision({
      method: request.method,
      origin: request.headers.get("origin"),
      secFetchSite: request.headers.get("sec-fetch-site"),
      host: request.headers.get("host"),
      protocol: new URL(request.url).protocol,
    });
    if (!decision.allow) return jsonError(decision.reason, 403);
    const { id } = await parseBody(request, schema);
    return jsonOk(await approveRender(id), "Approved.");
  } catch (error) {
    return routeError(error);
  }
}

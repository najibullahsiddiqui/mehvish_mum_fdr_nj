import { jsonOk, parseBody, routeError } from "@/lib/api";
import { appendPolicyVersion, listChannelPolicy } from "@/lib/channels/policy-store";
import { policyFieldsFromChannel } from "@/lib/channels/policy";
import { channelSchema } from "@/lib/validation";
import { z } from "zod";

const policySaveSchema = channelSchema.extend({
  guidelines: z.string().trim().max(4000).default(""),
  examples: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
  note: z.string().trim().max(200).default("Policy saved"),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    return jsonOk(await listChannelPolicy(id));
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const data = await parseBody(request, policySaveSchema);
    const saved = await appendPolicyVersion(id, policyFieldsFromChannel(data), data.note || "Policy saved");
    return jsonOk({ ...saved, createdAt: saved.createdAt.toISOString() }, "Policy saved.");
  } catch (error) {
    return routeError(error);
  }
}

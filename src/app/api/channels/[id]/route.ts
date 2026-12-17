import { HttpError, jsonOk, parseBody, routeError } from "@/lib/api";
import { policyFieldsFromChannel } from "@/lib/channels/policy";
import { appendPolicyVersion } from "@/lib/channels/policy-store";
import { prisma } from "@/lib/prisma";
import { serializeChannel } from "@/lib/serializers";
import { channelSchema } from "@/lib/validation";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const channel = await prisma.channelProfile.findUnique({
      where: { id },
      include: { accounts: { orderBy: { platform: "asc" } } },
    });
    if (!channel) throw new HttpError("Channel not found.", 404);
    const { accounts, ...profile } = channel;
    return jsonOk({
      ...serializeChannel(profile),
      accounts,
    });
  } catch (error) {
    return routeError(error);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const data = await parseBody(request, channelSchema);
    const existing = await prisma.channelProfile.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new HttpError("Channel not found.", 404);
    const channel = await prisma.channelProfile.update({ where: { id }, data });
    const latest = await prisma.channelPolicyVersion.findFirst({
      where: { channelId: id },
      orderBy: { versionNumber: "desc" },
    });
    await appendPolicyVersion(id, policyFieldsFromChannel({
      ...channel,
      guidelines: latest?.guidelines ?? "",
      examples: latest?.examples ?? [],
    }), "Channel profile saved");
    return jsonOk(serializeChannel(channel), "Channel saved.");
  } catch (error) {
    return routeError(error);
  }
}

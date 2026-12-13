import { jsonOk, parseBody, routeError } from "@/lib/api";
import { requestedChannelId, resolveChannelId, slugFromName } from "@/lib/channels/registry";
import { prisma } from "@/lib/prisma";
import { serializeChannel } from "@/lib/serializers";
import { channelSchema } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const channelId = await resolveChannelId(requestedChannelId(request));
    const channel = await prisma.channelProfile.findUnique({
      where: { id: channelId },
    });

    return jsonOk(channel ? serializeChannel(channel) : null);
  } catch (error) {
    return routeError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const data = await parseBody(request, channelSchema);
    const channelId = await resolveChannelId(requestedChannelId(request));
    const existing = await prisma.channelProfile.findUnique({
      where: { id: channelId },
      select: { id: true },
    });

    const channel = existing
      ? await prisma.channelProfile.update({
          where: { id: existing.id },
          data,
        })
      : await prisma.channelProfile.create({
          data: { ...data, slug: slugFromName(data.name) },
        });

    return jsonOk(serializeChannel(channel), "Channel brain saved.");
  } catch (error) {
    return routeError(error);
  }
}

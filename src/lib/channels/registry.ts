import { HttpError } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export function slugFromName(name: string) {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "channel";
}

export function requestedChannelId(request: Request) {
  return new URL(request.url).searchParams.get("channelId")?.trim() || null;
}

export function assertSameChannel(recordChannelId: string, requestedChannelId: string | null) {
  if (requestedChannelId && recordChannelId !== requestedChannelId) {
    throw new HttpError("Not found.", 404);
  }
}

export async function resolveChannelId(requested?: string | null) {
  if (requested) {
    const channel = await prisma.channelProfile.findUnique({
      where: { id: requested },
      select: { id: true },
    });
    if (!channel) throw new HttpError("Channel not found.", 404);
    return channel.id;
  }

  const channel = await prisma.channelProfile.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!channel) throw new HttpError("Create a channel before adding work to it.", 422);
  return channel.id;
}

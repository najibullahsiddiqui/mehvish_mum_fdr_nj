import { jsonOk, parseBody, routeError } from "@/lib/api";
import { requestedChannelId, resolveChannelId } from "@/lib/channels/registry";
import { prisma } from "@/lib/prisma";
import { serializeIdea } from "@/lib/serializers";
import { ideaCreateSchema } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const channelId = await resolveChannelId(requestedChannelId(request));
    const ideas = await prisma.idea.findMany({
      where: { channelId },
      orderBy: [{ priority: "asc" }, { updatedAt: "desc" }],
    });

    return jsonOk(ideas.map(serializeIdea));
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: Request) {
  try {
    const data = await parseBody(request, ideaCreateSchema);
    const channelId = await resolveChannelId(data.channelId);
    const idea = await prisma.idea.create({ data: { ...data, channelId } });

    return jsonOk(serializeIdea(idea), "Idea added.");
  } catch (error) {
    return routeError(error);
  }
}

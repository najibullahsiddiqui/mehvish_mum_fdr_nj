import { HttpError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { sampleDashboard } from "@/lib/sample-data";
import type { DashboardData } from "@/lib/types";
import { serializeAccount, serializeChannel, serializeGenerationLog, serializeIdea, serializeProject, serializeRandomRoomsSeries } from "@/lib/serializers";
import { getProviderStatusSnapshot } from "@/lib/providers/registry";
import { randomRoomsSeriesInclude } from "@/lib/random-rooms/service";

export async function getDashboardData(requestedChannelId?: string | null): Promise<DashboardData> {
  const providerStatus = await getProviderStatusSnapshot({ checkLocalHealth: true });

  try {
    const channels = await prisma.channelProfile.findMany({ orderBy: { createdAt: "asc" } });
    const requested = requestedChannelId?.trim() || null;
    const channel = requested
      ? channels.find((row) => row.id === requested) ?? null
      : channels[0] ?? null;
    if (requested && !channel) throw new HttpError("Channel not found.", 404);
    const channelWhere = channel ? { channelId: channel.id } : undefined;
    const [ideas, projects, logs, accounts, randomRoomsSeries] = await Promise.all([
      prisma.idea.findMany({
        where: channelWhere,
        orderBy: [{ priority: "asc" }, { updatedAt: "desc" }],
      }),
      prisma.videoProject.findMany({
        where: channelWhere,
        include: {
          researchBriefs: { orderBy: { createdAt: "desc" } },
          scripts: { orderBy: { createdAt: "desc" } },
          thumbnailPacks: { orderBy: { createdAt: "desc" } },
          uploadPacks: { orderBy: { createdAt: "desc" } },
          performanceEntries: { orderBy: { publishDate: "desc" } },
        },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.generationLog.findMany({
        where: channel ? { project: { channelId: channel.id } } : undefined,
        include: {
          project: {
            select: { topic: true },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      prisma.socialAccount.findMany({
        where: channel ? { channelId: channel.id } : { id: "__none__" },
        orderBy: [{ platform: "asc" }, { label: "asc" }],
      }),
      prisma.randomRoomsSeries.findMany({
        include: randomRoomsSeriesInclude,
        orderBy: [{ active: "desc" }, { updatedAt: "desc" }],
      }),
    ]);

    return {
      channel: channel ? serializeChannel(channel) : null,
      channels: channels.map((row) => ({ id: row.id, name: row.name, slug: row.slug })),
      accounts: accounts.map(serializeAccount),
      ideas: ideas.map(serializeIdea),
      projects: projects.map(serializeProject),
      logs: logs.map(serializeGenerationLog),
      randomRooms: {
        series: randomRoomsSeries.map(serializeRandomRoomsSeries),
      },
      providerStatus,
      dbAvailable: true,
    };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    console.warn("CreatorPilot is running in sample mode because the database is unavailable.", error);
    return {
      ...sampleDashboard,
      providerStatus,
    };
  }
}

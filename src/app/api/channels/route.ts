import { jsonOk, parseBody, routeError } from "@/lib/api";
import { slugFromName } from "@/lib/channels/registry";
import { prisma } from "@/lib/prisma";
import { serializeChannel } from "@/lib/serializers";
import { channelSchema } from "@/lib/validation";

export async function GET() {
  try {
    const channels = await prisma.channelProfile.findMany({
      orderBy: { createdAt: "asc" },
      include: { accounts: { orderBy: { platform: "asc" } } },
    });
    return jsonOk(channels.map(({ accounts, ...channel }) => ({
      ...serializeChannel(channel),
      accounts: accounts.map((account) => ({
        id: account.id,
        channelId: account.channelId,
        platform: account.platform,
        label: account.label,
        externalAccountId: account.externalAccountId,
        status: account.status,
      })),
    })));
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: Request) {
  try {
    const data = await parseBody(request, channelSchema);
    const base = slugFromName(data.name);
    const taken = await prisma.channelProfile.findUnique({ where: { slug: base }, select: { id: true } });
    const channel = await prisma.channelProfile.create({
      data: { ...data, slug: taken ? `${base}-${Date.now().toString(36)}` : base },
    });
    return jsonOk(serializeChannel(channel), "Channel created.");
  } catch (error) {
    return routeError(error);
  }
}

import { HttpError, jsonError, jsonOk, parseBody, routeError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { serializeAccount } from "@/lib/serializers";
import { accountConnectSchema } from "@/lib/validation";

type RouteContext = { params: Promise<{ id: string }> };

function isUniqueViolation(error: unknown) {
  return !!error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "P2002";
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const data = await parseBody(request, accountConnectSchema);
    const channel = await prisma.channelProfile.findUnique({ where: { id }, select: { id: true } });
    if (!channel) throw new HttpError("Channel not found.", 404);
    const account = await prisma.socialAccount.upsert({
      where: {
        channelId_platform_label: {
          channelId: id,
          platform: data.platform,
          label: data.label,
        },
      },
      create: {
        channelId: id,
        platform: data.platform,
        label: data.label,
        externalAccountId: data.externalAccountId,
        status: "connected",
      },
      update: {
        externalAccountId: data.externalAccountId,
        status: "connected",
      },
    });
    return jsonOk(serializeAccount(account), "Account connected.");
  } catch (error) {
    if (isUniqueViolation(error)) {
      return jsonError("That platform account is already connected to a channel.", 409);
    }
    return routeError(error);
  }
}

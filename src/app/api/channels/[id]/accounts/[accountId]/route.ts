import { HttpError, jsonOk, routeError } from "@/lib/api";
import { prisma } from "@/lib/prisma";

type RouteContext = { params: Promise<{ id: string; accountId: string }> };

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id, accountId } = await context.params;
    const account = await prisma.socialAccount.findFirst({
      where: { id: accountId, channelId: id },
      select: { id: true },
    });
    if (!account) throw new HttpError("Account not found.", 404);
    await prisma.socialAccount.delete({ where: { id: accountId } });
    return jsonOk({ id: accountId }, "Account removed.");
  } catch (error) {
    return routeError(error);
  }
}

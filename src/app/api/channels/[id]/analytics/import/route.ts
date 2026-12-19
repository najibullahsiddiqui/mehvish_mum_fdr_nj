import { HttpError, jsonOk, routeError } from "@/lib/api";
import { importPerformanceCsv } from "@/lib/analytics/csv-import";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id: channelId } = await context.params;
    const channel = await prisma.channelProfile.findUnique({ where: { id: channelId } });
    if (!channel) throw new HttpError("Not found.", 404);
    const body = (await request.json()) as { platform?: "youtube" | "instagram"; fileName?: string; csvText?: string };
    if (!body.csvText?.trim()) throw new HttpError("csvText is required.", 422);
    const result = await importPerformanceCsv({
      channelId,
      platform: body.platform || "youtube",
      fileName: body.fileName || "import.csv",
      csvText: body.csvText,
    });
    return jsonOk(result);
  } catch (error) {
    return routeError(error);
  }
}
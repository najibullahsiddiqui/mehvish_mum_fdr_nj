import { HttpError, jsonOk, routeError } from "@/lib/api";
import { buildCreativeDirectorPlan } from "@/lib/director/plan";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id: channelId } = await context.params;
    const channel = await prisma.channelProfile.findUnique({ where: { id: channelId } });
    if (!channel) throw new HttpError("Not found.", 404);
    const body = (await request.json()) as { prompt?: string; mode?: "manual" | "approval" | "autonomous" };
    const prompt = body.prompt?.trim();
    if (!prompt) throw new HttpError("prompt is required.", 422);
    const plan = await buildCreativeDirectorPlan(prompt, body.mode || "approval");
    return jsonOk({ plan, mockLlmBanner: plan.llmLabel === "mock" ? "MOCK OUTPUT — not genuine AI generation" : null });
  } catch (error) {
    return routeError(error);
  }
}
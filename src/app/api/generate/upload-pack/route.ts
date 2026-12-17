import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { runLoggedJsonGeneration } from "@/lib/ai/generation-runner";
import { CREATOR_SYSTEM_PROMPT, buildUploadPackPrompt } from "@/lib/ai/prompts";
import { uploadPackOutputSchema } from "@/lib/ai/schemas";
import { loadChannelPromptContext } from "@/lib/channels/policy-store";
import { HttpError, jsonOk, parseBody, routeError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { getProjectOrThrow } from "@/lib/project-query";
import { decideProjectStatus } from "@/lib/quality/decision";
import { serializeChannel, serializeProject, serializeUploadPack } from "@/lib/serializers";
import { projectGenerationSchema } from "@/lib/validation";

const uploadPackRequestSchema = projectGenerationSchema.extend({
  quality: z.unknown().optional(),
});

export async function POST(request: Request) {
  try {
    const input = await parseBody(request, uploadPackRequestSchema);
    const decision = decideProjectStatus({ status: "upload_pack", quality: input.quality });
    if (!decision.apply) {
      throw new HttpError(decision.failures.map((failure) => failure.message).join(" "), 422);
    }

    const projectRecord = await getProjectOrThrow(input.projectId, input.channelId);
    const channelRecord = await prisma.channelProfile.findUnique({ where: { id: projectRecord.channelId } });
    const project = serializeProject(projectRecord);
    const channel = channelRecord ? serializeChannel(channelRecord) : null;

    const result = await runLoggedJsonGeneration({
      featureName: "upload_pack",
      projectId: project.id,
      system: CREATOR_SYSTEM_PROMPT,
      prompt: buildUploadPackPrompt({ project, channel, policyContext: await loadChannelPromptContext(projectRecord.channelId), notes: input.notes }),
      schema: uploadPackOutputSchema,
      maxTokens: 3600,
    });
    const output = result.data;

    const pack = await prisma.uploadPack.create({
      data: {
        projectId: project.id,
        titleOptions: output.titleOptions,
        finalTitle: output.finalTitle,
        description: output.description,
        tags: output.tags,
        hashtags: output.hashtags,
        chapters: output.chapters,
        pinnedComment: output.pinnedComment,
        communityPost: output.communityPost,
        shortsCutdownIdeas: output.shortsCutdownIdeas,
        uploadChecklist: output.uploadChecklist,
        rawOutput: output as Prisma.InputJsonValue,
      },
    });

    await prisma.videoProject.update({
      where: { id: project.id },
      data: { status: "upload_pack" },
    });

    return jsonOk(serializeUploadPack(pack), "Upload pack generated.");
  } catch (error) {
    return routeError(error);
  }
}

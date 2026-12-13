import { HttpError } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export const CONFIRM_PROVIDER_HAS_NO_ACCEPTED_JOB = "CONFIRM_PROVIDER_HAS_NO_ACCEPTED_JOB";

export type UncertainGenerationReconciliation =
  | { action: "attach-provider-id"; providerJobId: string }
  | { action: "confirm-not-submitted"; confirmation: string };

/**
 * Recover a provider submission whose remote outcome is known by an operator,
 * but whose provider job ID was not persisted locally. This performs no provider
 * request and intentionally is not exposed as an unauthenticated HTTP route.
 */
export async function reconcileUncertainGenerationJob(
  jobId: string,
  reconciliation: UncertainGenerationReconciliation,
) {
  if (!jobId.trim()) throw new HttpError("Generation job ID is required.", 422);

  let providerJobId: string | null = null;
  if (reconciliation.action === "attach-provider-id") {
    providerJobId = reconciliation.providerJobId.trim();
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(providerJobId)) {
      throw new HttpError("Provider job ID must contain only letters, numbers, underscores or hyphens.", 422);
    }
  } else if (
    reconciliation.action === "confirm-not-submitted" &&
    reconciliation.confirmation !== CONFIRM_PROVIDER_HAS_NO_ACCEPTED_JOB
  ) {
    throw new HttpError("Explicit provider no-job confirmation is required before retry is unlocked.", 422);
  }

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "GenerationJob" WHERE id = ${jobId} FOR UPDATE`;
    const job = await tx.generationJob.findUnique({ where: { id: jobId } });
    if (!job) throw new HttpError("Generation job not found.", 404);
    if (
      job.status !== "SUBMITTING" ||
      job.errorCode !== "SUBMISSION_UNCERTAIN" ||
      job.providerJobId
    ) {
      throw new HttpError("Only a SUBMISSION_UNCERTAIN job without a provider ID can be reconciled.", 409);
    }
    if (job.provider === "local-tts") {
      if (providerJobId) {
        throw new HttpError("Voice has no remote provider ID. Confirm the audio file is absent before retrying.", 422);
      }
    } else if (!["runpod", "comfyui"].includes(job.provider)) {
      throw new HttpError("Manual provider reconciliation is limited to RunPod, ComfyUI, and local voice.", 422);
    }

    if (providerJobId) {
      const duplicate = await tx.generationJob.findFirst({
        where: { provider: job.provider, providerJobId },
      });
      if (duplicate && duplicate.id !== job.id) {
        throw new HttpError("That provider job ID is already attached to another generation job.", 409);
      }
      return tx.generationJob.update({
        where: { id: job.id },
        data: {
          providerJobId,
          status: "QUEUED",
          errorCode: null,
          errorMessage: null,
          completedAt: null,
          leaseUntil: null,
          nextPollAt: new Date(),
        },
      });
    }

    return tx.generationJob.update({
      where: { id: job.id },
      data: {
        status: "FAILED",
        errorCode: "SUBMISSION_CONFIRMED_NOT_ACCEPTED",
        errorMessage: "Operator checked provider records and confirmed no accepted job; a new attempt may be submitted.",
        completedAt: new Date(),
        leaseUntil: null,
        nextPollAt: null,
      },
    });
  });
}

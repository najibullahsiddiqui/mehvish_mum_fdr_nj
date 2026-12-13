import { beforeEach, expect, it, vi } from "vitest";
import {
  CONFIRM_PROVIDER_HAS_NO_ACCEPTED_JOB,
  reconcileUncertainGenerationJob,
} from "./generation-reconciliation";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  findUnique: vi.fn(),
  findFirst: vi.fn(),
  update: vi.fn(),
  transaction: vi.fn(),
}));
const job = {
  id: "job-uncertain",
  provider: "comfyui",
  providerJobId: null,
  status: "SUBMITTING",
  errorCode: "SUBMISSION_UNCERTAIN",
  errorMessage: "Reconcile with provider before retrying.",
};

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: mocks.transaction,
  },
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.transaction.mockImplementation(async (work: (tx: unknown) => unknown) => work({
    $queryRaw: mocks.query,
    generationJob: {
      findUnique: mocks.findUnique,
      findFirst: mocks.findFirst,
      update: mocks.update,
    },
  }));
  mocks.findUnique.mockResolvedValue(job);
  mocks.findFirst.mockResolvedValue(null);
  mocks.update.mockImplementation(({ data }: { data: Record<string, unknown> }) => ({ ...job, ...data }));
});

it("attaches a provider ID only after locking and verifying the uncertain row", async () => {
  const result = await reconcileUncertainGenerationJob(job.id, {
    action: "attach-provider-id",
    providerJobId: "remote_job_123",
  });
  expect(mocks.query).toHaveBeenCalledTimes(1);
  expect(mocks.findUnique).toHaveBeenCalledWith({ where: { id: job.id } });
  expect(mocks.findFirst).toHaveBeenCalledWith({
    where: { provider: "comfyui", providerJobId: "remote_job_123" },
  });
  expect(result).toMatchObject({
    status: "QUEUED",
    providerJobId: "remote_job_123",
    errorCode: null,
    leaseUntil: null,
  });
});

it("rejects an ID already attached to a different provider job", async () => {
  mocks.findFirst.mockResolvedValue({ id: "another-job" });
  await expect(reconcileUncertainGenerationJob(job.id, {
    action: "attach-provider-id",
    providerJobId: "remote_job_123",
  })).rejects.toThrow(/already attached/i);
  expect(mocks.update).not.toHaveBeenCalled();
});

it("requires explicit provider-check confirmation before making a new attempt safe", async () => {
  await expect(reconcileUncertainGenerationJob(job.id, {
    action: "confirm-not-submitted",
    confirmation: "yes",
  })).rejects.toThrow(/explicit provider no-job confirmation/i);
  const result = await reconcileUncertainGenerationJob(job.id, {
    action: "confirm-not-submitted",
    confirmation: CONFIRM_PROVIDER_HAS_NO_ACCEPTED_JOB,
  });
  expect(result).toMatchObject({
    status: "FAILED",
    providerJobId: null,
    errorCode: "SUBMISSION_CONFIRMED_NOT_ACCEPTED",
  });
});

it("rejects a job that is not currently submission-uncertain", async () => {
  mocks.findUnique.mockResolvedValue({ ...job, status: "QUEUED", providerJobId: "remote" });
  await expect(reconcileUncertainGenerationJob(job.id, {
    action: "attach-provider-id",
    providerJobId: "another_remote",
  })).rejects.toThrow(/only a submission_uncertain/i);
  expect(mocks.update).not.toHaveBeenCalled();
});

it("blocks a new voice attempt until the operator confirms no audio was kept", async () => {
  mocks.findUnique.mockResolvedValue({ ...job, provider: "local-tts" });
  await expect(reconcileUncertainGenerationJob(job.id, {
    action: "attach-provider-id",
    providerJobId: "remote_job_123",
  })).rejects.toThrow(/no remote provider ID/i);
  const result = await reconcileUncertainGenerationJob(job.id, {
    action: "confirm-not-submitted",
    confirmation: CONFIRM_PROVIDER_HAS_NO_ACCEPTED_JOB,
  });
  expect(result).toMatchObject({ status: "FAILED", errorCode: "SUBMISSION_CONFIRMED_NOT_ACCEPTED" });
});

it("rejects malformed provider IDs", async () => {
  await expect(reconcileUncertainGenerationJob(job.id, {
    action: "attach-provider-id",
    providerJobId: "https://provider.example/job/1",
  })).rejects.toThrow(/provider job ID/i);
  expect(mocks.transaction).not.toHaveBeenCalled();
});

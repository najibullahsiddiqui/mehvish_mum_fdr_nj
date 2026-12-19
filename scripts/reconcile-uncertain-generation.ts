import "../src/lib/env/load-local-env";
import { prisma } from "../src/lib/prisma";
import {
  CONFIRM_PROVIDER_HAS_NO_ACCEPTED_JOB,
  reconcileUncertainGenerationJob,
} from "../src/lib/random-rooms/generation-reconciliation";

const [jobId, action, value] = process.argv.slice(2);
if (!jobId || !action || (action !== "attach" && action !== "confirm-not-submitted")) {
  console.error(
    "Usage: npm run jobs:reconcile-uncertain -- <job-id> attach <provider-job-id>\n" +
    "   or: npm run jobs:reconcile-uncertain -- <job-id> confirm-not-submitted " +
    CONFIRM_PROVIDER_HAS_NO_ACCEPTED_JOB,
  );
  process.exitCode = 2;
} else {
  try {
    const result = await reconcileUncertainGenerationJob(
      jobId,
      action === "attach"
        ? { action: "attach-provider-id", providerJobId: value || "" }
        : { action: "confirm-not-submitted", confirmation: value || "" },
    );
    console.log(`Reconciled generation job ${result.id}: status=${result.status}, provider=${result.provider}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Generation reconciliation failed.");
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

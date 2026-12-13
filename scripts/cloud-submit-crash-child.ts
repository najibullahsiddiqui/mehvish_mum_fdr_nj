import { submitShotImageJob } from "../src/lib/random-rooms/production-service";

const shotId = process.env.CP2_CRASH_TEST_SHOT_ID;
if (!shotId) throw new Error("CP2_CRASH_TEST_SHOT_ID is required.");

await submitShotImageJob(shotId, {
  regenerate: true,
  afterProviderAccepted: () => {
    // The isolated HTTP fixture has already returned an accepted remote ID.
    // Kill this OS process before production-service can persist that ID.
    process.kill(process.pid, "SIGKILL");
  },
});
process.exit(91); // Reaching this line means the crash seam did not fire.

import { submitShotImageJob, submitShotVideoJob, synthesizeDialogueVoice } from "../src/lib/random-rooms/production-service";

const shotId = process.env.CP2_CRASH_TEST_SHOT_ID;
if (!shotId) throw new Error("CP2_CRASH_TEST_SHOT_ID is required.");

const killAfterAcceptance = () => {
  // The isolated HTTP fixture has already returned an accepted remote ID.
  // Kill this OS process before production-service can persist that ID.
  process.kill(process.pid, "SIGKILL");
};

if (process.env.CP2_CRASH_TEST_KIND === "video") {
  await submitShotVideoJob(shotId, { regenerate: true, afterProviderAccepted: killAfterAcceptance });
} else if (process.env.CP2_CRASH_TEST_KIND === "voice") {
  const dialogueId = process.env.CP2_CRASH_TEST_DIALOGUE_ID;
  if (!dialogueId) throw new Error("CP2_CRASH_TEST_DIALOGUE_ID is required.");
  await synthesizeDialogueVoice(dialogueId, { afterAudioWritten: killAfterAcceptance });
} else {
  await submitShotImageJob(shotId, { regenerate: true, afterProviderAccepted: killAfterAcceptance });
}
process.exit(91); // Reaching this line means the crash seam did not fire.

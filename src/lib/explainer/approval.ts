/** Owner approval of one rendered explainer. It is tied to the script and video that were watched. */
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";

export async function renderFingerprint(scriptPath: string, videoPath: string) {
  const [script, video] = await Promise.all([readFile(scriptPath), stat(videoPath)]);
  return createHash("sha256").update(script).update(`${video.size}:${Math.round(video.mtimeMs)}`).digest("hex");
}

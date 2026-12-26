import type { SilenceSpan } from "@/lib/render/audio-trim";

/** A quiet word ending or start adds a little to the pause the script asked for. */
const SLACK_SEC = 0.4;

/**
 * Silences that the script did not ask for. A silence is planned only when it sits on a scene boundary
 * and is not much longer than the script's pause; dead air inside a scene, or a long gap, still counts.
 */
export function unplannedSilences(spans: SilenceSpan[], sceneEndsSec: number[], pauseSec: number) {
  return spans.filter((span) => {
    const onBoundary = sceneEndsSec.some((end) => end >= span.startSec - 0.1 && end <= span.endSec + 0.1);
    return !onBoundary || span.endSec - span.startSec > pauseSec + SLACK_SEC;
  });
}

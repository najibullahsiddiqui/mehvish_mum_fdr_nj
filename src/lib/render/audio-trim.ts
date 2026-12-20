import { execFile } from "node:child_process";
import { rename, rm } from "node:fs/promises";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/** Removes leading and trailing near-silence from a speech file. Inner pauses are kept. */
export function trimSilenceFilter(thresholdDb = -50) {
  const edge = `silenceremove=start_periods=1:start_threshold=${thresholdDb}dB:start_silence=0.04`;
  return `${edge},areverse,${edge},areverse`;
}

/**
 * Trims the edges of a narration file in place. Keeps the original when the trimmed
 * result is missing or too short, so a quiet voice is never replaced by nothing.
 */
export async function trimSpeechEdges(input: {
  ffmpegPath: string;
  audioPath: string;
  probeDuration: (filePath: string) => Promise<number>;
  minDurationSec?: number;
}) {
  const trimmedPath = `${input.audioPath}.trim.wav`;
  try {
    await execFileAsync(
      input.ffmpegPath,
      ["-hide_banner", "-y", "-i", input.audioPath, "-af", trimSilenceFilter(), trimmedPath],
      { timeout: 60_000, windowsHide: true },
    );
    const trimmedSec = await input.probeDuration(trimmedPath);
    if (!(trimmedSec >= (input.minDurationSec ?? 0.3))) {
      await rm(trimmedPath, { force: true });
      return { trimmed: false };
    }
    await rename(trimmedPath, input.audioPath);
    return { trimmed: true };
  } catch {
    await rm(trimmedPath, { force: true });
    return { trimmed: false };
  }
}

export type SilenceSpan = { startSec: number; endSec: number };

export function parseSilenceSpans(stderr: string): SilenceSpan[] {
  const spans: SilenceSpan[] = [];
  let start: number | null = null;
  for (const line of stderr.split(/\r?\n/)) {
    const s = line.match(/silence_start:\s*(-?\d+(?:\.\d+)?)/);
    if (s) start = Math.max(0, Number(s[1]));
    const e = line.match(/silence_end:\s*(\d+(?:\.\d+)?)/);
    if (e && start !== null) {
      spans.push({ startSec: start, endSec: Number(e[1]) });
      start = null;
    }
  }
  return spans;
}

/**
 * Shortens inner pauses longer than maxPauseSec to exactly maxPauseSec by dropping their middle.
 * Speech is never cut: only samples inside a detected pause are removed. Returns null when nothing changes.
 */
export function pauseCompressionFilter(spans: SilenceSpan[], maxPauseSec = 0.4) {
  const cuts = spans
    .filter((span) => span.endSec - span.startSec > maxPauseSec + 0.01)
    .map((span) => {
      const keepEach = maxPauseSec / 2;
      return { from: span.startSec + keepEach, to: span.endSec - keepEach };
    });
  if (!cuts.length) return null;
  const expr = cuts.map((cut) => `between(t,${cut.from.toFixed(3)},${cut.to.toFixed(3)})`).join("+");
  return `aselect='not(${expr})',asetpts=N/SR/TB`;
}

/** Compresses inner narration pauses in place so dead air stays under the measured silence threshold. */
export async function compressLongPauses(input: { ffmpegPath: string; audioPath: string; maxPauseSec?: number }) {
  const compressedPath = `${input.audioPath}.pause.wav`;
  try {
    const { stderr } = await execFileAsync(
      input.ffmpegPath,
      ["-hide_banner", "-nostats", "-i", input.audioPath, "-af", "silencedetect=noise=-35dB:d=0.3", "-f", "null", "-"],
      { timeout: 60_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
    );
    const filter = pauseCompressionFilter(parseSilenceSpans(stderr), input.maxPauseSec);
    if (!filter) return { compressed: false };
    await execFileAsync(input.ffmpegPath, ["-hide_banner", "-y", "-i", input.audioPath, "-af", filter, compressedPath], {
      timeout: 60_000,
      windowsHide: true,
    });
    await rename(compressedPath, input.audioPath);
    return { compressed: true };
  } catch {
    await rm(compressedPath, { force: true });
    return { compressed: false };
  }
}

/** Scene length that follows the narration closely, aligned to whole frames. */
export function sceneDurationForSpeech(spokenSec: number, fps = 30, tailSec = 0.25, minSec = 1.5) {
  const raw = Math.max(minSec, spokenSec + tailSec);
  return Math.ceil(raw * fps) / fps;
}

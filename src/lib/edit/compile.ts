import type { EditDecisionList } from "@/lib/edit/edl";

export type CompiledFfmpegPlan = {
  filterComplex: string;
  maps: string[];
  audioFilters: string[];
  loudnormPass1: string[];
  loudnormPass2: (measured: string) => string[];
  notes: string[];
};

function kenBurnsFilter(
  inputLabel: string,
  outputLabel: string,
  durationSec: number,
  width: number,
  height: number,
  fps: number,
  motion?: EditDecisionList["video"][0]["motion"],
) {
  const zoomTo = motion?.kenBurns?.zoomTo ?? 1.06;
  const frames = Math.max(1, Math.round(durationSec * fps));
  return `[${inputLabel}]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},zoompan=z='min(zoom+0.0008,${zoomTo})':d=${frames}:s=${width}x${height}:fps=${fps}[${outputLabel}]`;
}

export function subtitleFilterPath(filePath: string) {
  return filePath.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

export function compileEdlToFfmpeg(edl: EditDecisionList): CompiledFfmpegPlan {
  const notes: string[] = [];
  const videoChains: string[] = [];
  edl.video.forEach((clip, index) => {
    const inLabel = `v${index}`;
    videoChains.push(kenBurnsFilter(`${index}:v`, inLabel, clip.durationSec, edl.width, edl.height, edl.fps, clip.motion));
    if (clip.motion?.punchZoom) {
      notes.push(`punch_zoom_planned:${clip.id}@${clip.motion.punchZoom.atSec}s`);
    }
    if (clip.kind === "image") notes.push(`image_clip:${clip.id}`);
  });
  const concatInputs = edl.video.map((_, index) => `[v${index}]`).join("");
  let filterComplex = `${videoChains.join(";")};${concatInputs}concat=n=${edl.video.length}:v=1:a=0[vcat]`;
  if (edl.captions.assPath) {
    filterComplex += `;[vcat]subtitles='${subtitleFilterPath(edl.captions.assPath)}'[vout]`;
    notes.push(`captions_${edl.captions.timing}`);
  } else {
    filterComplex += `;[vcat]null[vout]`;
  }
  const maps = ["-map", "[vout]"];
  const audioFilters: string[] = [];
  const voiceIndex = edl.video.length;
  if (edl.voice?.path) {
    audioFilters.push(`[${voiceIndex}:a]volume=1[vce]`);
    if (edl.music?.path) {
      const duck = edl.music.duckUnderVoiceDb ?? 8;
      audioFilters.push(`[${voiceIndex + 1}:a]volume=${edl.music.gainDb ?? -18}dB[bed]`);
      audioFilters.push(`[vce]asplit=2[vce1][vce2]`);
      audioFilters.push(`[bed][vce1]sidechaincompress=threshold=0.08:ratio=8:attack=200:release=1000[ducked]`);
      audioFilters.push(`[ducked][vce2]amix=inputs=2:duration=longest:weights=0.4 1[amix]`);
      notes.push(`music_duck_${duck}db`);
    } else {
      audioFilters.push(`[vce]anull[aout]`);
    }
  }
  const loudnormPass1 = [
    "-af",
    `loudnorm=I=${edl.loudness.targetLUFS}:TP=${edl.loudness.truePeakDb}:LRA=11:print_format=json`,
  ];
  const loudnormPass2 = (measuredJson: string) => [
    "-af",
    `loudnorm=I=${edl.loudness.targetLUFS}:TP=${edl.loudness.truePeakDb}:LRA=11:measured_I=${measuredJson}:linear=true`,
  ];
  notes.push("deterministic_compiler_no_shell");
  return { filterComplex, maps, audioFilters, loudnormPass1, loudnormPass2, notes };
}

export function estimateMusicDuckDb(edl: EditDecisionList) {
  return edl.music?.duckUnderVoiceDb ?? 0;
}

export function parseLoudnormMeasuredI(stderr: string) {
  const match = stderr.match(/"input_i"\s*:\s*"(-?\d+(?:\.\d+)?)"/);
  return match?.[1] ?? null;
}

export function parseLoudnormStats(stderr: string) {
  const pick = (key: string) => stderr.match(new RegExp(`"${key}"\\s*:\\s*"(-?\\d+(?:\\.\\d+)?)"`))?.[1] ?? null;
  return {
    input_i: pick("input_i"),
    input_tp: pick("input_tp"),
    input_lra: pick("input_lra"),
    input_thresh: pick("input_thresh"),
    target_offset: pick("target_offset"),
  };
}

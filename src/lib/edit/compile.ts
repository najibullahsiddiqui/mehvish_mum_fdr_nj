import type { EditDecisionList } from "@/lib/edit/edl";

export type CompiledFfmpegPlan = {
  filterComplex: string;
  maps: string[];
  audioFilters: string[];
  loudnormPass1: string[];
  loudnormPass2: (measured: string) => string[];
  notes: string[];
};

function kenBurnsFilter(inputLabel: string, outputLabel: string, durationSec: number, motion?: EditDecisionList["video"][0]["motion"]) {
  const zoomTo = motion?.kenBurns?.zoomTo ?? 1.06;
  const frames = Math.max(1, Math.round(durationSec * 30));
  return `[${inputLabel}]zoompan=z='min(zoom+0.0008,${zoomTo})':d=${frames}:s=1080x1920,fps=30[${outputLabel}]`;
}

export function compileEdlToFfmpeg(edl: EditDecisionList): CompiledFfmpegPlan {
  const notes: string[] = [];
  const videoChains: string[] = [];
  edl.video.forEach((clip, index) => {
    const inLabel = `v${index}`;
    videoChains.push(kenBurnsFilter(`${index}:v`, inLabel, clip.durationSec, clip.motion));
    if (clip.motion?.punchZoom) {
      notes.push(`punch_zoom_planned:${clip.id}@${clip.motion.punchZoom.atSec}s`);
    }
  });
  const concatInputs = edl.video.map((_, index) => `[v${index}]`).join("");
  const filterComplex = `${videoChains.join(";")};${concatInputs}concat=n=${edl.video.length}:v=1:a=0[vcat]`;
  const maps = ["-map", "[vcat]"];
  const audioFilters: string[] = [];
  if (edl.voice?.path) {
    audioFilters.push(`[1:a]volume=1[voice]`);
    if (edl.music?.path) {
      const duck = edl.music.duckUnderVoiceDb ?? 8;
      audioFilters.push(`[2:a]volume=${edl.music.gainDb ?? -18}dB[bed]`);
      audioFilters.push(`[bed][voice]sidechaincompress=threshold=0.08:ratio=8:attack=200:release=1000[ducked]`);
      audioFilters.push(`[ducked][voice]amix=inputs=2:duration=longest:weights=0.4 1[amix]`);
      notes.push(`music_duck_${duck}db`);
    } else {
      audioFilters.push(`[voice]anull[aout]`);
    }
  }
  const loudnormPass1 = [
    "-af",
    `loudnorm=I=${edl.loudness.targetLUFS}:TP=${edl.loudness.truePeakDb}:LRA=11:print_format=json`,
  ];
  const loudnormPass2 = (measuredJson: string) => [
    "-af",
    `loudnorm=I=${edl.loudness.targetLUFS}:TP=${edl.loudness.truePeakDb}:LRA=11:measured_I=${measuredJson}`,
  ];
  return { filterComplex, maps, audioFilters, loudnormPass1, loudnormPass2, notes };
}

export function estimateMusicDuckDb(edl: EditDecisionList) {
  return edl.music?.duckUnderVoiceDb ?? 0;
}
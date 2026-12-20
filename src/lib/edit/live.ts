import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { readFile, rename, rm } from "node:fs/promises";
import { promisify } from "node:util";
import { clipStartsSec, edlDurationSec, transitionInto, transitionStyleInto, type EditDecisionList, type EdlClip, TRANSITION_STYLES } from "@/lib/edit/edl";
import { refineLoudness } from "@/lib/render/encode";

const execFileAsync = promisify(execFile);

/**
 * Live EDL executor. One FFmpeg run turns a validated edit decision list into the final video:
 * camera moves over stills, crossfades, a hook punch-in, titles, a progress bar, burned captions,
 * the voice lines, an original procedural music bed ducked under the voice, transition sounds and
 * loudness normalization. The EDL that produced a render is the record of what was edited.
 */

export function escapeDrawtext(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'").replace(/%/g, "\\%").slice(0, 80);
}

function filterPath(filePath: string) {
  return filePath.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

const n = (value: number, digits = 4) => Number(value.toFixed(digits)).toString();

/** Eased 0..1 progress over the clip, so moves start and stop gently. */
function easedProgress(frames: number) {
  return `(1-cos(PI*on/${Math.max(1, frames - 1)}))/2`;
}

/**
 * zoompan expressions for one camera move over a still. The picture is upscaled first so the
 * move stays smooth. punchZoom adds a punch-in that settles back within about a third of a second.
 */
export function cameraFilter(clip: Pick<EdlClip, "durationSec" | "motion">, width: number, height: number, fps: number) {
  const frames = Math.max(1, Math.round(clip.durationSec * fps));
  const from = clip.motion?.kenBurns?.zoomFrom ?? 1;
  const to = clip.motion?.kenBurns?.zoomTo ?? 1.1;
  const camera = clip.motion?.camera ?? "push-in";
  const p = easedProgress(frames);
  let zoom: string;
  let x = "iw/2-(iw/zoom/2)";
  const y = "ih/2-(ih/zoom/2)";
  switch (camera) {
    case "pull-out":
      zoom = `${n(to)}-${n(to - from)}*${p}`;
      break;
    case "pan-left":
      zoom = n(Math.max(to, 1.08));
      x = `(iw-iw/zoom)*(1-${p})`;
      break;
    case "pan-right":
      zoom = n(Math.max(to, 1.08));
      x = `(iw-iw/zoom)*${p}`;
      break;
    case "static":
      // A still that never moves reads as a frozen frame, so static keeps a barely visible drift.
      zoom = `1+0.03*${p}`;
      break;
    default:
      zoom = `${n(from)}+${n(to - from)}*${p}`;
  }
  const punch = clip.motion?.punchZoom;
  if (punch && punch.scale > 1) {
    const local = `(on/${fps}-${n(punch.atSec)})`;
    zoom = `(${zoom})*if(gte(${local},0),1+${n(punch.scale - 1)}*exp(-10*${local}),1)`;
  }
  return [
    `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase`,
    `crop=${width * 2}:${height * 2}`,
    `zoompan=z='${zoom}':x='${x}':y='${y}':d=${frames}:s=${width}x${height}:fps=${fps}`,
  ].join(",");
}

export type TransitionStyle = (typeof TRANSITION_STYLES)[number];
const XFADE_STYLE: Record<TransitionStyle, string> = { dissolve: "fade", "slide-up": "slideup", "slide-left": "smoothleft", "zoom-in": "zoomin" };

/**
 * Original pad: a slow four-chord progression (vi-IV-I-V in C) built from sine partials. Two layers
 * swell in turn, half a chord apart, so the bed never drops to silence and no chord change clicks:
 * each layer is silent at the moment its own chord changes. Made here, so it carries no third-party rights.
 */
export function proceduralPadExpression(chordSec = 4, detune = 0) {
  const layer = (time: string) => {
    const step = `mod(floor(${time}/${chordSec}),4)`;
    const root = `if(eq(${step},0),220,if(eq(${step},1),174.61,if(eq(${step},2),261.63,196)))`;
    const third = `if(eq(${step},0),1.1892,1.2599)`;
    const freq = (ratio: string) => `2*PI*(${root})*${ratio}*(1+${detune})*t`;
    const swell = `pow(sin(PI*mod(${time},${chordSec})/${chordSec}),0.7)`;
    return `${swell}*(0.30*sin(${freq("0.5")})+0.22*sin(${freq("1")})+0.16*sin(${freq(third)})+0.14*sin(${freq("1.4983")}))`;
  };
  return `0.7*(${layer("t")}+${layer(`(t+${chordSec / 2})`)})`;
}

export function sfxSource(kind: "whoosh" | "impact", gainDb: number) {
  if (kind === "impact") {
    // Falling sub thump plus a short noise transient.
    return `aevalsrc='0.9*sin(2*PI*(48+60*exp(-18*t))*t)*exp(-5*t)+0.25*random(0)*exp(-60*t)':s=48000:d=0.8,volume=${n(gainDb, 1)}dB`;
  }
  return `anoisesrc=d=0.6:c=pink:r=48000:a=0.7,highpass=f=350,lowpass=f=5000,afade=t=in:d=0.35:curve=exp,afade=t=out:st=0.35:d=0.25,volume=${n(gainDb, 1)}dB`;
}

/** Sound effects are placed so their loudest moment lands on atSec. */
const SFX_PEAK_SEC = { whoosh: 0.35, impact: 0 } as const;

export type LiveRenderOptions = {
  partialPath: string;
  preset: string;
  crf: number;
  /** drawtext fontfile value, already escaped for a filter graph. */
  fontFile: string;
};

export type LiveRenderPlan = {
  args: string[];
  durationSec: number;
  clipStartsSec: number[];
  /** Capabilities this plan exercises, recorded with the render. */
  applied: string[];
};

export function buildLiveRenderArgs(edl: EditDecisionList, options: LiveRenderOptions): LiveRenderPlan {
  const { width: W, height: H, fps } = edl;
  const total = edlDurationSec(edl);
  const starts = clipStartsSec(edl);
  const applied = new Set<string>();
  const args = ["-y", "-hide_banner"];
  const graph: string[] = [];

  edl.video.forEach((clip) => args.push("-i", clip.assetPath));
  edl.video.forEach((clip, index) => {
    const chain: string[] = [];
    if (clip.kind === "image") {
      chain.push(cameraFilter(clip, W, H, fps));
      applied.add(`camera:${clip.motion?.camera ?? "push-in"}`);
      if (clip.motion?.punchZoom) applied.add("punch-zoom");
    } else {
      const outSec = clip.outSec ?? clip.inSec + clip.durationSec;
      // tpad holds the last frame only if a source clip is shorter than its slot, so timing never drifts.
      chain.push(`trim=start=${n(clip.inSec)}:end=${n(outSec)}`, "setpts=PTS-STARTPTS", `scale=${W}:${H}:force_original_aspect_ratio=increase`, `crop=${W}:${H}`, `tpad=stop_mode=clone:stop_duration=${n(clip.durationSec)}`);
      if (clip.inSec > 0 || clip.outSec !== undefined) applied.add("trim");
    }
    // One timebase everywhere: xfade refuses inputs whose timebases differ, and concat output changes it.
    chain.push(`fps=${fps}`, "format=yuv420p", "setsar=1", `trim=duration=${n(clip.durationSec)}`, "setpts=PTS-STARTPTS", `settb=1/${fps}`);
    if (clip.title) {
      chain.push(
        `drawtext=fontfile=${options.fontFile}:text='${escapeDrawtext(clip.title)}':fontcolor=white:fontsize=${Math.round(H / 34)}:x=(w-text_w)/2:y=h*0.075:box=1:boxcolor=black@0.5:boxborderw=16:alpha='min(1,t/0.4)'`,
      );
      applied.add("title");
    }
    graph.push(`[${index}:v]${chain.join(",")}[c${index}]`);
  });

  let current = "c0";
  let length = edl.video[0]!.durationSec;
  for (let index = 1; index < edl.video.length; index += 1) {
    const xf = transitionInto(edl, index);
    const label = `j${index}`;
    if (xf > 0) {
      const style = XFADE_STYLE[transitionStyleInto(edl, index)];
      graph.push(`[${current}][c${index}]xfade=transition=${style}:duration=${n(xf)}:offset=${n(length - xf)}[${label}]`);
      length += edl.video[index]!.durationSec - xf;
      applied.add(`crossfade:${style}`);
    } else {
      graph.push(`[${current}][c${index}]concat=n=2:v=1:a=0,settb=1/${fps}[${label}]`);
      length += edl.video[index]!.durationSec;
      applied.add("cut");
    }
    current = label;
  }

  const finish: string[] = [];
  if (edl.progressBar) {
    graph.push(`color=c=white@0.85:s=${W}x${Math.max(4, Math.round(H / 200))}:r=${fps}:d=${n(total)},format=rgba[bar]`);
    graph.push(`[${current}][bar]overlay=x='-W+W*t/${n(total)}':y=0:shortest=1[vb]`);
    current = "vb";
    applied.add("progress-bar");
  }
  if (edl.captions.assPath) {
    finish.push(`ass='${filterPath(edl.captions.assPath)}'`);
    applied.add(`captions:${edl.captions.timing}`);
  } else if (edl.captions.srtPath) {
    const marginV = Math.round(288 * (edl.captions.safeZone.marginBottomPercent / 100));
    finish.push(`subtitles='${filterPath(edl.captions.srtPath)}':force_style='Alignment=2,FontSize=18,Outline=2,Shadow=1,MarginV=${marginV}'`);
    applied.add(`captions:${edl.captions.timing}:srt`);
  }
  if (edl.watermark) {
    finish.push(`drawtext=fontfile=${options.fontFile}:text='${escapeDrawtext(edl.watermark)}':fontcolor=white@0.85:fontsize=${Math.round(H / 48)}:x=(w-text_w)/2:y=h*0.035:box=1:boxcolor=red@0.55:boxborderw=8`);
    applied.add("watermark");
  }
  finish.push("format=yuv420p");
  graph.push(`[${current}]${finish.join(",")}[vout]`);

  // Audio.
  const voices = [...edl.voices];
  if (edl.voice?.path) voices.push({ path: edl.voice.path, startSec: 0 });
  let inputIndex = edl.video.length;
  const mixInputs: string[] = [];
  voices.forEach((voice, index) => {
    args.push("-i", voice.path);
    const ms = Math.round(voice.startSec * 1000);
    graph.push(`[${inputIndex}:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay=${ms}|${ms}[vo${index}]`);
    inputIndex += 1;
  });
  let voiceKey: string | null = null;
  if (voices.length) {
    graph.push(`${voices.map((_, index) => `[vo${index}]`).join("")}amix=inputs=${voices.length}:normalize=0:dropout_transition=0,asplit=2[voice][vkeyraw]`);
    // The ducker stops when its key stops, so the key runs to the end and the bed carries the outro.
    graph.push(`[vkeyraw]apad=whole_dur=${n(total)}[vkey]`);
    mixInputs.push("[voice]");
    voiceKey = "[vkey]";
    applied.add("voice");
  }

  if (edl.music) {
    // A short fade so the bed carries the outro; a long fade after the last word measures as dead air.
    const fadeSec = Math.min(0.5, total / 4);
    const fadeOut = Math.max(0, total - fadeSec);
    let bedSource: string;
    if (edl.music.source === "procedural") {
      bedSource = `aevalsrc='${proceduralPadExpression()}|${proceduralPadExpression(4, 0.003)}':s=48000:d=${n(total)},lowpass=f=1600,aecho=0.8:0.6:90|170:0.25|0.18`;
      applied.add("music:procedural");
    } else {
      args.push("-stream_loop", "-1", "-i", edl.music.path!);
      bedSource = `[${inputIndex}:a]atrim=0:${n(total)}`;
      inputIndex += 1;
      applied.add("music:file");
    }
    graph.push(`${bedSource},aformat=sample_rates=48000:channel_layouts=stereo,volume=${n(edl.music.gainDb, 1)}dB,afade=t=in:d=1,afade=t=out:st=${n(fadeOut)}:d=${n(fadeSec)}[bed]`);
    if (voiceKey) {
      // Ratio grows with the requested duck depth; threshold sits just under speech level.
      const ratio = Math.min(20, Math.max(2, Math.round(edl.music.duckUnderVoiceDb)));
      graph.push(`[bed]${voiceKey}sidechaincompress=threshold=0.02:ratio=${ratio}:attack=15:release=350[ducked]`);
      mixInputs.push("[ducked]");
      applied.add("music-duck");
    } else {
      mixInputs.push("[bed]");
    }
  } else if (voiceKey) {
    graph.push(`${voiceKey}anullsink`);
  }

  edl.sfx.forEach((effect, index) => {
    const ms = Math.max(0, Math.round((effect.atSec - SFX_PEAK_SEC[effect.kind]) * 1000));
    graph.push(`${sfxSource(effect.kind, effect.gainDb)},aformat=sample_rates=48000:channel_layouts=stereo,adelay=${ms}|${ms}[sx${index}]`);
    mixInputs.push(`[sx${index}]`);
    applied.add(`sfx:${effect.kind}`);
  });

  const hasAudio = mixInputs.length > 0;
  if (hasAudio) {
    graph.push(
      `${mixInputs.join("")}amix=inputs=${mixInputs.length}:normalize=0:dropout_transition=0,apad=whole_dur=${n(total)},atrim=0:${n(total)},loudnorm=I=${edl.loudness.targetLUFS}:TP=${edl.loudness.truePeakDb}:LRA=11,aresample=48000[aout]`,
    );
    applied.add("loudness");
  }

  args.push("-filter_complex", graph.join(";"), "-map", "[vout]");
  if (hasAudio) args.push("-map", "[aout]");
  else args.push("-an");
  args.push("-t", n(total), "-c:v", "libx264", "-preset", options.preset, "-crf", String(options.crf), "-pix_fmt", "yuv420p", "-r", String(fps));
  if (hasAudio) args.push("-c:a", "aac", "-b:a", "192k");
  args.push("-movflags", "+faststart", options.partialPath);
  return { args, durationSec: total, clipStartsSec: starts, applied: [...applied].sort() };
}

export async function executeEdl(input: { ffmpegPath: string; edl: EditDecisionList; outputPath: string } & LiveRenderOptions) {
  const plan = buildLiveRenderArgs(input.edl, input);
  try {
    await execFileAsync(input.ffmpegPath, plan.args, { timeout: 30 * 60_000, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
    const refined = plan.applied.includes("loudness")
      ? await refineLoudness(input.ffmpegPath, input.partialPath, input.edl.loudness.targetLUFS, input.edl.loudness.truePeakDb)
      : false;
    await rename(input.partialPath, input.outputPath);
    const bytes = await readFile(input.outputPath);
    return {
      plan,
      loudnessRefined: refined,
      checksum: createHash("sha256").update(bytes).digest("hex"),
      byteLength: bytes.byteLength,
    };
  } catch (error) {
    await rm(input.partialPath, { force: true });
    throw error;
  }
}

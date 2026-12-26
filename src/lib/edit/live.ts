import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { clipStartsSec, edlDurationSec, transitionInto, transitionStyleInto, type EditDecisionList, type EdlClip, GRADES, MUSIC_MOODS, SFX_KINDS, TRANSITION_STYLES } from "@/lib/edit/edl";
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
function clipFrames(durationSec: number, fps: number) {
  return Math.max(1, Math.round(durationSec * fps));
}

function easedProgress(frames: number) {
  return `(1-cos(PI*on/${Math.max(1, frames - 1)}))/2`;
}

/**
 * zoompan expressions for one camera move over a still. The picture is upscaled first so the
 * move stays smooth. punchZoom adds a punch-in that settles back within about a third of a second.
 */
export function cameraFilter(clip: Pick<EdlClip, "durationSec" | "motion">, width: number, height: number, fps: number, depth = 1) {
  const frames = Math.max(1, Math.round(clip.durationSec * fps));
  const from = clip.motion?.kenBurns?.zoomFrom ?? 1;
  const to = clip.motion?.kenBurns?.zoomTo ?? 1.1;
  // depth scales how far the camera travels: parallax moves the foreground more than the background.
  const span = (to - from) * depth;
  const camera = clip.motion?.camera ?? "push-in";
  const p = easedProgress(frames);
  let zoom: string;
  let x = "iw/2-(iw/zoom/2)";
  let y = "ih/2-(ih/zoom/2)";
  switch (camera) {
    case "pull-out":
      zoom = `${n(from + span)}-${n(span)}*${p}`;
      break;
    case "pan-left":
      zoom = n(1 + Math.max(0.08, to - 1) * depth);
      x = `(iw-iw/zoom)*(1-${p})`;
      break;
    case "pan-right":
      zoom = n(1 + Math.max(0.08, to - 1) * depth);
      x = `(iw-iw/zoom)*${p}`;
      break;
    case "rise":
      // Tilt up the picture: reveals what is above, used for wonder and scale.
      zoom = n(1 + Math.max(0.1, to - 1) * depth);
      y = `(ih-ih/zoom)*(1-${p})`;
      break;
    case "shake": {
      // Handheld unease: a slow push plus small, irregular drift (two incommensurate sines per axis).
      zoom = `${n(1.08 + 0.04 * depth)}+${n(0.04 * depth)}*${p}`;
      const ax = n(0.006 * depth);
      const ay = n(0.005 * depth);
      x = `iw/2-(iw/zoom/2)+iw*${ax}*(sin(on*0.37)+0.6*sin(on*0.91))`;
      y = `ih/2-(ih/zoom/2)+ih*${ay}*(sin(on*0.29+1)+0.6*sin(on*0.83))`;
      break;
    }
    case "snap-zoom": {
      // A fast push in the first quarter second, then a slow drift: comic or dramatic emphasis.
      const snap = `min(1,on/${Math.max(1, Math.round(fps * 0.25))})`;
      zoom = `1+${n(0.16 * depth)}*(1-pow(1-${snap},3))+${n(0.03 * depth)}*${p}`;
      break;
    }
    case "static":
      // A still that never moves reads as a frozen frame, so static keeps a barely visible drift.
      zoom = `1+${n(0.03 * depth)}*${p}`;
      break;
    default:
      zoom = `${n(from)}+${n(span)}*${p}`;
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

type Grade = (typeof GRADES)[number];
/** Colour grades: lift shadows toward one hue and highlights toward another, then contrast and saturation. */
export const GRADE_FILTERS: Record<Grade, string> = {
  neutral: "eq=contrast=1.03:saturation=1.02",
  "cool-night": "colorbalance=rs=-0.06:gs=-0.01:bs=0.09:rm=-0.03:bm=0.04:rh=0.03:bh=-0.02,eq=contrast=1.08:saturation=0.92:gamma=0.97",
  "warm-gold": "colorbalance=rs=0.05:gs=0.01:bs=-0.05:rh=0.06:gh=0.02:bh=-0.06,eq=contrast=1.05:saturation=1.06",
  "teal-orange": "colorbalance=rs=-0.07:gs=0.01:bs=0.07:rh=0.08:gh=0.02:bh=-0.08,eq=contrast=1.08:saturation=1.1",
  vivid: "eq=contrast=1.06:saturation=1.22",
};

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

type Mood = (typeof MUSIC_MOODS)[number];
type MoodSpec = { roots: number[]; minor: boolean; chordSec: number; pulseHz: number; pluck: boolean; sparkle: number; gain: number };
/** Each mood is an original chord loop and a texture: minor or major, how fast it moves, a pulse, plucks, sparkle. */
export const MOOD_SPECS: Record<Mood, MoodSpec> = {
  intrigue: { roots: [220, 174.61, 146.83, 164.81], minor: true, chordSec: 4, pulseHz: 0, pluck: false, sparkle: 0.06, gain: 0.9 },
  tension: { roots: [110, 116.54, 110, 103.83], minor: true, chordSec: 4, pulseHz: 1.6, pluck: false, sparkle: 0, gain: 1 },
  urgency: { roots: [146.83, 130.81, 116.54, 130.81], minor: true, chordSec: 2, pulseHz: 4, pluck: false, sparkle: 0.04, gain: 1.05 },
  wonder: { roots: [261.63, 196, 220, 174.61], minor: false, chordSec: 4, pulseHz: 0, pluck: false, sparkle: 0.16, gain: 0.95 },
  warmth: { roots: [174.61, 261.63, 196, 261.63], minor: false, chordSec: 4, pulseHz: 0, pluck: false, sparkle: 0.08, gain: 0.9 },
  playful: { roots: [261.63, 349.23, 392, 261.63], minor: false, chordSec: 2, pulseHz: 3, pluck: true, sparkle: 0.05, gain: 0.85 },
};

function moodExpression(mood: Mood, detune: number) {
  const spec = MOOD_SPECS[mood];
  const step = `mod(floor(t/${spec.chordSec}),4)`;
  const [r0, r1, r2, r3] = spec.roots;
  const root = `if(eq(${step},0),${r0},if(eq(${step},1),${r1},if(eq(${step},2),${r2},${r3})))`;
  const third = spec.minor ? "1.1892" : "1.2599";
  const f = (ratio: string) => `2*PI*(${root})*${ratio}*(1+${detune})*t`;
  // Chord changes fade through a soft dip so they never click.
  const chordEnv = `pow(sin(PI*(mod(t,${spec.chordSec})+0.15)/(${spec.chordSec}+0.3)),0.5)`;
  const pulse = spec.pluck ? `exp(-9*mod(t,${n(1 / spec.pulseHz)}))` : spec.pulseHz ? `(0.65+0.35*pow(sin(PI*t*${spec.pulseHz}),2))` : "1";
  const body = `0.30*sin(${f("0.5")})+0.22*sin(${f("1")})+0.16*sin(${f(third)})+0.13*sin(${f("1.4983")})${spec.sparkle ? `+${spec.sparkle}*sin(${f("4")})*(0.5+0.5*sin(2*PI*0.25*t))` : ""}`;
  return `${spec.gain}*${chordEnv}*${pulse}*(${body})`;
}

/**
 * Procedural score that follows the story: each mood plays from its time on and crossfades over 1.5 s
 * into the next. Built here from sine partials, so it carries no third-party rights.
 */
export function moodScoreExpression(moods: Array<{ atSec: number; mood: Mood }>, totalSec: number, detune = 0) {
  const sorted = [...moods].sort((a, b) => a.atSec - b.atSec);
  if (!sorted.length) return proceduralPadExpression(4, detune);
  const fade = 0.75;
  return sorted
    .map((section, index) => {
      const start = index === 0 ? -10 : section.atSec;
      const end = sorted[index + 1]?.atSec ?? totalSec + 10;
      const weight = `clip((t-${n(start)}+${fade})/${fade * 2},0,1)*clip((${n(end)}-t+${fade})/${fade * 2},0,1)`;
      return `${weight}*(${moodExpression(section.mood, detune)})`;
    })
    .join("+");
}

type SfxKind = (typeof SFX_KINDS)[number];
export function sfxSource(kind: SfxKind, gainDb: number) {
  if (kind === "riser") {
    // Rising tone and noise over 1.6 s, loudest at its end: builds into a reveal.
    return `aevalsrc='(0.35*sin(2*PI*(180+520*t*t/2.56)*t)+0.25*(random(0)-0.5))*pow(t/1.6,2)':s=48000:d=1.6,highpass=f=120,volume=${n(gainDb, 1)}dB`;
  }
  if (kind === "boom") {
    // Deep, long sub hit for a stakes reveal.
    return `aevalsrc='0.95*sin(2*PI*(36+40*exp(-6*t))*t)*exp(-2.2*t)':s=48000:d=1.8,volume=${n(gainDb, 1)}dB`;
  }
  if (kind === "pop") {
    // Short comic pop.
    return `aevalsrc='0.8*sin(2*PI*(1200-5000*t)*t)*exp(-45*t)':s=48000:d=0.18,volume=${n(gainDb, 1)}dB`;
  }
  if (kind === "impact") {
    // Falling sub thump plus a short noise transient.
    return `aevalsrc='0.9*sin(2*PI*(48+60*exp(-18*t))*t)*exp(-5*t)+0.25*random(0)*exp(-60*t)':s=48000:d=0.8,volume=${n(gainDb, 1)}dB`;
  }
  return `anoisesrc=d=0.6:c=pink:r=48000:a=0.7,highpass=f=350,lowpass=f=5000,afade=t=in:d=0.35:curve=exp,afade=t=out:st=0.35:d=0.25,volume=${n(gainDb, 1)}dB`;
}

/** Sound effects are placed so their loudest moment lands on atSec. */
const SFX_PEAK_SEC: Record<SfxKind, number> = { whoosh: 0.35, impact: 0, riser: 1.6, boom: 0, pop: 0 };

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
  // Parallax foregrounds come after the clips, so clip index and input index stay the same.
  let inputIndex = edl.video.length;
  const foregroundInput = new Map<number, number>();
  edl.video.forEach((clip, index) => {
    if (clip.kind === "image" && clip.layers) {
      args.push("-i", clip.layers.foregroundPath);
      foregroundInput.set(index, inputIndex);
      inputIndex += 1;
    }
  });
  edl.video.forEach((clip, index) => {
    const chain: string[] = [];
    const fg = foregroundInput.get(index);
    if (clip.kind === "image" && fg !== undefined) {
      // Background plate travels half as far and is softened a little; the cutout travels further on top.
      graph.push(`[${index}:v]${cameraFilter(clip, W, H, fps, 0.5)},gblur=sigma=1.2[bg${index}]`);
      graph.push(`[${fg}:v]format=rgba,${cameraFilter(clip, W, H, fps, 1.6)}[fg${index}]`);
      graph.push(`[bg${index}][fg${index}]overlay=0:0:format=auto[pl${index}]`);
      applied.add("parallax");
      applied.add(`camera:${clip.motion?.camera ?? "push-in"}`);
      if (clip.motion?.punchZoom) applied.add("punch-zoom");
    } else if (clip.kind === "image") {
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
    // Exactly round(duration x fps) frames per clip: padded first, then cut by frame count. Offsets below
    // are counted in the same whole frames, so rounding cannot accumulate across clips. (Before this, a
    // 51 s edit lost its picture at 24.9 s: the chain ran out of frames before a late crossfade began.)
    chain.push(`fps=${fps}`, "format=yuv420p", "setsar=1", "tpad=stop_mode=clone:stop_duration=0.5", `trim=end_frame=${clipFrames(clip.durationSec, fps)}`, "setpts=PTS-STARTPTS", `settb=1/${fps}`);
    if (clip.title) {
      chain.push(
        `drawtext=fontfile=${options.fontFile}:text='${escapeDrawtext(clip.title)}':fontcolor=white:fontsize=${Math.round(H / 34)}:x=(w-text_w)/2:y=h*0.075:box=1:boxcolor=black@0.5:boxborderw=16:alpha='min(1,t/0.4)'`,
      );
      applied.add("title");
    }
    graph.push(`[${fg !== undefined ? `pl${index}` : `${index}:v`}]${chain.join(",")}[c${index}]`);
  });

  let current = "c0";
  // Length of the joined chain in whole frames.
  let frames = clipFrames(edl.video[0]!.durationSec, fps);
  for (let index = 1; index < edl.video.length; index += 1) {
    const xf = transitionInto(edl, index);
    const label = `j${index}`;
    const clipLength = clipFrames(edl.video[index]!.durationSec, fps);
    if (xf > 0) {
      const style = XFADE_STYLE[transitionStyleInto(edl, index)];
      const xfFrames = Math.max(1, Math.min(Math.round(xf * fps), frames - 1, clipLength - 1));
      const offsetFrames = frames - xfFrames;
      graph.push(`[${current}][c${index}]xfade=transition=${style}:duration=${n(xfFrames / fps)}:offset=${n(offsetFrames / fps)}[${label}]`);
      frames = offsetFrames + clipLength;
      applied.add(`crossfade:${style}`);
    } else {
      graph.push(`[${current}][c${index}]concat=n=2:v=1:a=0,settb=1/${fps}[${label}]`);
      frames += clipLength;
      applied.add("cut");
    }
    current = label;
  }

  // Whole-frame rounding can leave the picture a frame or two short of the audio: hold the last frame.
  graph.push(`[${current}]tpad=stop_mode=clone:stop_duration=1[held]`);
  current = "held";
  const finish: string[] = [];
  if (edl.look) {
    const look = [GRADE_FILTERS[edl.look.grade]];
    if (edl.look.vignette) look.push("vignette=angle=PI/5");
    if (edl.look.grain > 0) look.push(`noise=alls=${Math.round(edl.look.grain)}:allf=t`);
    graph.push(`[${current}]${look.join(",")}[graded]`);
    current = "graded";
    applied.add(`grade:${edl.look.grade}`);
    if (edl.look.vignette) applied.add("vignette");
    if (edl.look.grain > 0) applied.add("grain");
  }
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
    if (edl.music.source === "procedural" && edl.music.moods?.length) {
      // Rendered at 22.05 kHz (it is low-passed at 1.8 kHz anyway) to keep the expression cheap.
      bedSource = `aevalsrc='${moodScoreExpression(edl.music.moods, total)}|${moodScoreExpression(edl.music.moods, total, 0.003)}':s=22050:d=${n(total)},lowpass=f=1800,aecho=0.8:0.6:90|170:0.25|0.18,aresample=48000`;
      applied.add("music:procedural");
      applied.add("music:moods");
    } else if (edl.music.source === "procedural") {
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
  // A long video's filter graph does not fit on a Windows command line, so it goes in a file.
  const graphFile = `${input.partialPath}.filters.txt`;
  const args = [...plan.args];
  const graphAt = args.indexOf("-filter_complex");
  if (graphAt >= 0 && args.join(" ").length > 24_000) {
    await writeFile(graphFile, args[graphAt + 1]!);
    args.splice(graphAt, 2, "-/filter_complex", graphFile);
  }
  try {
    await execFileAsync(input.ffmpegPath, args, { timeout: 30 * 60_000, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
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

import { describe, expect, it } from "vitest";
import { clipStartsSec, edlDurationSec, validateEdl } from "@/lib/edit/edl";
import { buildLiveRenderArgs, cameraFilter, proceduralPadExpression } from "@/lib/edit/live";
import { buildStoryEdl, STORY_EDIT, transitionStyleFor } from "@/lib/edit/story";

const base = {
  version: 1,
  templateId: "t",
  width: 720,
  height: 1280,
  captions: { timing: "measured", safeZone: { marginBottomPercent: 20, marginRightPercent: 12 } },
  loudness: { targetLUFS: -14, truePeakDb: -1.5 },
} as const;

const options = { partialPath: "out.partial.mp4", preset: "veryfast", crf: 23, fontFile: "font.ttf" };

function filterGraph(args: string[]) {
  return args[args.indexOf("-filter_complex") + 1]!;
}

describe("EDL timing", () => {
  it("overlaps crossfaded clips and keeps cuts end to end", () => {
    const edl = validateEdl({
      ...base,
      video: [
        { id: "a", assetPath: "a.png", kind: "image", durationSec: 4 },
        { id: "b", assetPath: "b.png", kind: "image", durationSec: 3 },
        { id: "c", assetPath: "c.mp4", durationSec: 2 },
      ],
      transitions: [{ atClipIndex: 1, kind: "crossfade", durationSec: 0.3 }],
    });
    expect(clipStartsSec(edl)).toEqual([0, 3.7, 6.7]);
    expect(edlDurationSec(edl)).toBeCloseTo(8.7);
  });

  it("refuses a crossfade with no previous clip, a licensed clip without a license, and late sounds", () => {
    const video = [{ id: "a", assetPath: "a.png", durationSec: 2 }];
    expect(() => validateEdl({ ...base, video, transitions: [{ atClipIndex: 0, kind: "crossfade", durationSec: 0.3 }] })).toThrow(/no previous clip/);
    expect(() => validateEdl({ ...base, video: [{ ...video[0], rights: "licensed" }] })).toThrow(/licenseId/);
    expect(() => validateEdl({ ...base, video, sfx: [{ kind: "impact", atSec: 5 }] })).toThrow(/after the timeline/);
    expect(() => validateEdl({ ...base, video, music: { source: "file" } })).toThrow(/needs a path/);
  });

  it("accepts AI-generated clips", () => {
    const edl = validateEdl({ ...base, video: [{ id: "a", assetPath: "a.png", kind: "image", durationSec: 2, rights: "ai-generated" }] });
    expect(edl.video[0]!.rights).toBe("ai-generated");
  });
});

describe("live EDL executor", () => {
  const full = validateEdl({
    ...base,
    captions: { ...base.captions, assPath: "C:/media/captions.ass" },
    video: [
      { id: "hook", assetPath: "1.png", kind: "image", durationSec: 3, title: "Rice: what's true?", motion: { camera: "push-in", punchZoom: { atSec: 0, scale: 1.12 } } },
      { id: "two", assetPath: "2.png", kind: "image", durationSec: 3, motion: { camera: "pan-left" } },
      { id: "three", assetPath: "3.mp4", kind: "video", durationSec: 2, inSec: 1 },
    ],
    voices: [{ path: "v1.wav", startSec: 0.1 }, { path: "v2.wav", startSec: 2.85 }],
    music: { source: "procedural", gainDb: -20, duckUnderVoiceDb: 10 },
    sfx: [{ kind: "impact", atSec: 0 }, { kind: "whoosh", atSec: 2.85 }],
    progressBar: true,
    transitions: [{ atClipIndex: 1, kind: "crossfade", durationSec: 0.3, style: "slide-up" }, { atClipIndex: 2, kind: "cut" }],
  });
  const plan = buildLiveRenderArgs(full, options);
  const graph = filterGraph(plan.args);

  it("executes every capability the EDL can express", () => {
    expect(plan.applied).toEqual(
      expect.arrayContaining([
        "camera:push-in", "camera:pan-left", "punch-zoom", "title", "trim", "crossfade:slideup", "cut",
        "progress-bar", "captions:measured", "voice", "music:procedural", "music-duck", "sfx:impact", "sfx:whoosh", "loudness",
      ]),
    );
    expect(graph).toContain("xfade=transition=slideup:duration=0.3:offset=2.7");
    // A cut resets the timebase so a later crossfade accepts it.
    expect(graph).toContain("concat=n=2:v=1:a=0,settb=1/30");
    expect(graph).toContain("sidechaincompress");
    expect(graph).toContain("ratio=10");
    expect(graph).toContain("loudnorm=I=-14:TP=-1.5");
    expect(graph).toContain("ass='C\\:/media/captions.ass'");
    expect(graph).toContain("adelay=2850|2850");
    expect(graph).toContain("trim=start=1:end=3");
    expect(graph).toContain("text='Rice\\: what\\'s true?'");
    expect(plan.durationSec).toBeCloseTo(7.7);
    expect(plan.args.slice(-1)[0]).toBe("out.partial.mp4");
  });

  it("keeps the ducking key running to the end so the bed carries the outro", () => {
    expect(graph).toMatch(/\[vkeyraw\]apad=whole_dur=7\.7\[vkey\]/);
    expect(graph).toContain("afade=t=out:st=7.2:d=0.5");
  });

  it("puts the whoosh peak on the transition", () => {
    // Whoosh peaks 0.35 s in, so it starts 0.35 s early.
    expect(graph).toContain("adelay=2500|2500[sx1]");
  });

  it("renders silent video when there is no audio at all", () => {
    const silent = buildLiveRenderArgs(validateEdl({ ...base, video: [{ id: "a", assetPath: "a.mp4", durationSec: 2 }] }), options);
    expect(silent.args).toContain("-an");
    expect(silent.applied).not.toContain("loudness");
  });

  it("falls back to plain subtitles when no styled captions exist", () => {
    const srt = buildLiveRenderArgs(
      validateEdl({ ...base, captions: { ...base.captions, srtPath: "C:/m/captions.srt" }, video: [{ id: "a", assetPath: "a.mp4", durationSec: 2 }] }),
      options,
    );
    expect(filterGraph(srt.args)).toContain("subtitles='C\\:/m/captions.srt'");
  });

  it("moves the camera differently for each move", () => {
    const clip = (camera: "push-in" | "pull-out" | "pan-left" | "pan-right" | "static") => cameraFilter({ durationSec: 2, motion: { camera } }, 720, 1280, 30);
    const filters = new Set((["push-in", "pull-out", "pan-left", "pan-right", "static"] as const).map(clip));
    expect(filters.size).toBe(5);
    expect(clip("pan-left")).toContain("x='(iw-iw/zoom)*(1-");
    expect(cameraFilter({ durationSec: 2, motion: { punchZoom: { atSec: 0, scale: 1.12 } } }, 720, 1280, 30)).toContain("exp(-10*");
  });

  it("builds a pad that swells in two offset layers", () => {
    const pad = proceduralPadExpression(4);
    expect(pad).toContain("mod(t,4)");
    expect(pad).toContain("mod((t+2),4)");
  });
});

describe("story editing decisions", () => {
  const scenes = [3, 4, 5, 4, 2.5].map((spokenSec, index) => ({
    assetPath: `${index}.png`,
    kind: "image" as const,
    rights: "ai-generated" as const,
    voicePath: `v${index}.wav`,
    spokenSec,
  }));
  const story = buildStoryEdl({ templateId: "s", width: 720, height: 1280, platform: "shorts", scenes, captions: { timing: "measured" } });

  it("starts each line after its clip begins and ends it before the next crossfade", () => {
    story.scenes.forEach((scene, index) => {
      expect(scene.voiceStartSec).toBeGreaterThan(scene.clipStartSec);
      const voiceEnd = scene.voiceStartSec + scenes[index]!.spokenSec;
      const next = story.scenes[index + 1];
      if (next) expect(voiceEnd).toBeLessThanOrEqual(next.clipStartSec + 1e-6);
    });
    expect(story.edl.voices.map((voice) => voice.startSec)).toEqual(story.scenes.map((scene) => scene.voiceStartSec));
  });

  it("opens on a punch-in with an impact, varies the camera, and pairs slides with whooshes", () => {
    expect(story.edl.video[0]!.motion?.punchZoom?.scale).toBe(STORY_EDIT.hookPunchScale);
    expect(story.edl.sfx[0]).toMatchObject({ kind: "impact", atSec: 0 });
    const cameras = story.edl.video.map((clip) => clip.motion?.camera);
    for (let index = 1; index < cameras.length; index += 1) expect(cameras[index]).not.toBe(cameras[index - 1]);
    const slides = story.edl.transitions.filter((t) => t.kind === "crossfade" && t.style !== "dissolve").length;
    expect(story.edl.sfx.filter((s) => s.kind === "whoosh")).toHaveLength(slides);
    expect(story.edl.progressBar).toBe(true);
    expect(story.edl.music).toMatchObject({ source: "procedural" });
  });

  it("cuts a long still into wide and tight framings without moving the voice", () => {
    const long = buildStoryEdl({
      templateId: "s",
      width: 720,
      height: 1280,
      platform: "shorts",
      scenes: [scenes[0]!, { ...scenes[1]!, spokenSec: 15 }, scenes[2]!],
      captions: { timing: "measured" },
    });
    const ids = long.edl.video.map((clip) => clip.id);
    expect(ids).toEqual(["scene-1", "scene-2-1", "scene-2-2", "scene-2-3", "scene-3"]);
    expect(long.edl.transitions.map((t) => t.kind)).toEqual(["crossfade", "cut", "cut", "crossfade"]);
    expect(long.edl.video[2]!.motion?.kenBurns?.zoomFrom).toBeGreaterThan(1.2);
    const sceneTwo = long.edl.video.slice(1, 4).reduce((total, clip) => total + clip.durationSec, 0);
    expect(sceneTwo).toBeCloseTo(long.scenes[1]!.durationSec, 5);
    // The third scene's clip starts where the scene timing says it does.
    expect(clipStartsSec(long.edl)[4]).toBeCloseTo(long.scenes[2]!.clipStartSec, 3);
  });

  it("chooses a slide after the hook and a dissolve into the close", () => {
    expect(transitionStyleFor(1, 5)).toBe("slide-up");
    expect(transitionStyleFor(4, 5)).toBe("dissolve");
  });

  it("leaves the progress bar off long videos and can drop the music", () => {
    const long = buildStoryEdl({ templateId: "l", width: 1280, height: 720, platform: "long", scenes, captions: { timing: "approximate" }, music: null });
    expect(long.edl.progressBar).toBe(false);
    expect(long.edl.music).toBeUndefined();
  });
});

describe("Random Rooms episode edit", () => {
  it("cuts inside a scene, dissolves between scenes, and places lines on the edited timeline", async () => {
    const { buildEpisodeEdl } = await import("@/lib/edit/episode");
    const { edl, captions } = buildEpisodeEdl({
      templateId: "rr",
      width: 720,
      height: 1280,
      fps: 30,
      srtPath: "e.srt",
      scenes: [
        {
          id: "s1",
          durationSec: 6,
          shots: [{ id: "a", durationSec: 3, localVideoPath: "a.mp4" }, { id: "b", durationSec: 2, localVideoPath: "b.mp4" }],
          dialogue: [{ shotId: "b", captionText: "Hi Glitch", startOffsetMs: 200, durationEstimateMs: 1000, localVoicePath: "l1.wav" }],
        },
        {
          id: "s2",
          durationSec: 3,
          shots: [{ id: "c", durationSec: 3, localVideoPath: "c.mp4" }],
          dialogue: [{ shotId: null, captionText: "Hello Rex", startOffsetMs: 0, durationEstimateMs: null, localVoicePath: null }],
        },
      ],
    });
    // Scene 1 holds its last shot to fill the planned 6 s.
    expect(edl.video.map((clip) => clip.durationSec)).toEqual([3, 3, 3]);
    expect(edl.transitions).toEqual([
      { atClipIndex: 1, kind: "cut", durationSec: 0 },
      { atClipIndex: 2, kind: "crossfade", durationSec: 0.3, style: "dissolve" },
    ]);
    expect(edl.voices).toEqual([{ path: "l1.wav", startSec: 3.2 }]);
    expect(captions[1]).toMatchObject({ text: "Hello Rex", startMs: 5700 });
    expect(edl.captions).toMatchObject({ srtPath: "e.srt", timing: "approximate" });
    expect(edl.music).toMatchObject({ source: "procedural" });
  });
});

import { describe, expect, it } from "vitest";
import { checkCreativeScript, cleanNarration, incompleteSentence, type CreativeScript } from "@/lib/creative/script-check";
import { rankHooks, scoreHook } from "@/lib/creative/hooks";
import { CONTENT_STYLES } from "@/lib/creative/styles";
import { judgeImage, type ImageAnalysis } from "@/lib/creative/image-qc";
import { buildStyledAss, chunkStyledCaptions } from "@/lib/creative/captions";
import { planStoryboard } from "@/lib/creative/storyboard";
import { buildCreativeEdl, gapBefore, planTimeline } from "@/lib/creative/timeline";
import { evaluateCreativeGate, CREATIVE_DISCLAIMER } from "@/lib/creative/gate";
import { buildLiveRenderArgs, moodScoreExpression } from "@/lib/edit/live";

const story = CONTENT_STYLES["story-thriller"];

function script(overrides: Partial<Record<string, string>> = {}): CreativeScript {
  const text = {
    hook: "The lighthouse went dark at midnight, and only Mara knew why.",
    setup: "Mara had kept the light on Gull Rock for thirty winters, climbing one hundred steps each night with a lantern and a thermos of tea.",
    stakes: "A cargo ship was due before dawn, and without the light it would hit the rocks in the fog.",
    escalation: "She replaced the fuse with shaking hands, but the lamp stayed dead. Then the backup battery cracked in the cold, the radio went silent, and the fog rolled in thicker than she had ever seen it.",
    turn: "In the storeroom she found her grandfather's old brass mirror, still wrapped in sailcloth, and through the window the full moon was rising behind the clouds.",
    payoff: "At midnight the lighthouse shone again, moonlight bouncing off brass, and the ship turned slowly toward safe water.",
    ...overrides,
  };
  return {
    styleId: "story-thriller",
    topic: "A lighthouse keeper's last night",
    title: "The Brass Mirror",
    logline: "A keeper saves a ship with moonlight.",
    world: { setting: "a stone lighthouse on a rocky island", palette: "deep blue, amber, grey", era: "", characters: [{ name: "Mara", look: "woman in her sixties, yellow raincoat" }] },
    beats: story.beats.map((spec) => ({ role: spec.role, emotion: spec.emotion, narration: text[spec.role as keyof typeof text]!, visual: { subject: "Mara", action: "climbing stairs", setting: "lighthouse", shot: "medium" as const }, emphasis: [] })),
    claims: [],
  };
}

describe("script validation", () => {
  it("passes a complete, safe story", () => {
    const result = checkCreativeScript(script(), story);
    expect(result.issues.filter((issue) => issue.severity !== "note")).toEqual([]);
    expect(result.pass).toBe(true);
  });

  it("finds the cut-off hook that shipped in session 2", () => {
    expect(incompleteSentence("In the middle of the night, a sudden power…")).not.toBeNull();
    expect(incompleteSentence("The lamp died and.")).not.toBeNull();
    const result = checkCreativeScript(script({ hook: "In the middle of the night, a sudden power…" }), story);
    expect(result.issues.some((issue) => issue.code === "incomplete_sentence" && issue.beat === "hook")).toBe(true);
  });

  it("flags greetings, filler, calls to action and fiction presented as true", () => {
    const result = checkCreativeScript(script({ hook: "Hey guys, this is a true story about a lighthouse.", payoff: "The ship was safe. Like and subscribe for more stories." }), story);
    const codes = result.issues.map((issue) => issue.code);
    expect(codes).toEqual(expect.arrayContaining(["greeting", "irrelevant_cta", "misleading_framing"]));
    expect(result.pass).toBe(false);
  });

  it("blocks unsafe advice with the exact words as evidence", () => {
    const rice = checkCreativeScript(script({ escalation: "So she decided to store the cooked rice in a paper bag overnight, and the lamp stayed dead." }), story);
    const generator = checkCreativeScript(script({ escalation: "They chose to run the generator inside the garage to stay warm, and the lamp stayed dead." }), story);
    expect(rice.issues.find((issue) => issue.code === "unsafe_advice")?.severity).toBe("block");
    expect(generator.issues.find((issue) => issue.code === "unsafe_advice")?.evidence).toMatch(/generator/);
  });

  it("requires a ledger entry for factual claims in an explainer", () => {
    const explainer = CONTENT_STYLES["curiosity-explainer"];
    const base = { ...script(), styleId: "curiosity-explainer" as const, beats: script().beats.map((beat) => ({ ...beat, emotion: explainer.beats.find((spec) => spec.role === beat.role)?.emotion ?? beat.emotion })) };
    base.beats[3] = { ...base.beats[3]!, narration: "Studies show that octopuses have three hearts and blue blood, which moves oxygen in cold water." };
    const unsupported = checkCreativeScript(base, explainer);
    expect(unsupported.issues.some((issue) => issue.code === "unsupported_claim")).toBe(true);
    const supported = checkCreativeScript({ ...base, claims: [{ text: "Octopuses have three hearts and blue blood.", support: "source", source: "Smithsonian Ocean" }] }, explainer);
    expect(supported.issues.some((issue) => issue.code === "unsupported_claim")).toBe(false);
  });

  it("cleans greetings, filler and CTAs without inventing words", () => {
    expect(cleanNarration("Hey guys, basically the light went out... Subscribe for more!")).toBe("The light went out.");
  });
});

describe("hook ranking", () => {
  it("prefers a complete, concrete open loop over a greeting or hype", () => {
    const ranked = rankHooks(["Hey guys, today we talk about lighthouses.", "You won't believe this insane lighthouse story!", "The lighthouse went dark at midnight, and only Mara knew why."], "lighthouse keeper");
    expect(ranked[0]!.hook).toMatch(/^The lighthouse went dark/);
    expect(ranked[0]!.evidence.join(" ")).toMatch(/complete sentence/);
    expect(scoreHook("A sudden power…", { topicWords: [] }).score).toBeLessThan(3);
  });
});

function analysis(overrides: Partial<{ poster: number; text: number; panels: number; prompt: number; margin: number; std: number }> = {}): ImageAnalysis {
  return {
    width: 512,
    height: 768,
    pixels: { meanLuma: 0.3, lumaStd: overrides.std ?? 0.12, clippedDark: 0, clippedBright: 0, sharpness: 2, halvesSimilarityLR: 0.5, halvesSimilarityTB: 0.2, margins: { top: 0, bottom: overrides.margin ?? 0, left: 0, right: 0 } },
    clip: { model: "clip", defects: { text: overrides.text ?? 0.04, panels: overrides.panels ?? 0.05, deformed: 0.6, lowQuality: 0.5, poster: overrides.poster ?? 0.3, stacked: 0.3 }, promptSimilarity: overrides.prompt ?? 0.27 },
  };
}

describe("image verdicts (thresholds calibrated on session 3 pictures)", () => {
  it("rejects a poster layout, a printed border, panels and off-prompt pictures", () => {
    expect(judgeImage(analysis({ poster: 0.954, text: 0.187 })).accept).toBe(false);
    expect(judgeImage(analysis({ margin: 0.214 })).accept).toBe(false);
    expect(judgeImage(analysis({ panels: 0.7 })).accept).toBe(false);
    expect(judgeImage(analysis({ prompt: 0.15 })).accept).toBe(false);
    expect(judgeImage(analysis({ std: 0.01 })).accept).toBe(false);
  });
  it("accepts clean frames that once scored high on the poster contrast alone", () => {
    expect(judgeImage(analysis({ poster: 0.81, text: 0.039 })).accept).toBe(true);
  });
});

describe("styled captions", () => {
  const words = "The lighthouse went dark at midnight, and only Mara knew why.".split(" ").map((word, index) => ({ word, startMs: index * 300, endMs: index * 300 + 260, emphasis: word === "midnight," }));
  it("breaks short lines at punctuation and the word limit, with no gaps between lines", () => {
    const chunks = chunkStyledCaptions(words, { maxWordsPerLine: 3, maxCharsPerLine: 18 });
    expect(chunks.every((chunk) => chunk.words.length <= 3)).toBe(true);
    expect(chunks.map((chunk) => chunk.words.map((word) => word.word).join(" "))).toContain("went dark at");
    chunks.slice(1).forEach((chunk, index) => expect(chunks[index]!.endMs).toBeLessThanOrEqual(chunk.startMs + 1));
  });
  it("highlights the spoken word, keeps emphasis colour and reports readability", () => {
    const built = buildStyledAss({ words, look: story.captions, timing: "measured" });
    expect(built.ass).toContain(story.captions.activeColor);
    expect(built.ass).toContain(story.captions.emphasisColor);
    expect(built.ass).toContain("\\t(0,110,");
    expect(built.report.maxWordsPerLine).toBeLessThanOrEqual(3);
    expect(built.report.emphasized).toBe(1);
  });
});

describe("storyboard, timeline and EDL", () => {
  const s = script();
  const spoken = [3.2, 7, 5, 6.5, 5, 6];
  const shots = planStoryboard(s, story, spoken);
  const beats = s.beats.map((beat, index) => ({ role: beat.role, emotion: beat.emotion, voicePath: `v${index}.wav`, spokenSec: spoken[index]! }));
  const timeline = planTimeline({ beats, shots, style: story });

  it("gives long beats a second shot and keeps prompts free of negations", () => {
    expect(shots.filter((shot) => shot.beatIndex === 1).length).toBeGreaterThanOrEqual(2);
    expect(shots.every((shot) => !/\bno (text|letters|words)\b/i.test(shot.prompt))).toBe(true);
    expect(shots[0]!.camera).toBe("push-in");
  });

  it("holds a dramatic pause before the payoff and covers the whole timeline with shots", () => {
    expect(gapBefore("payoff", story)).toBeGreaterThan(gapBefore("setup", story));
    const end = timeline.clips[timeline.clips.length - 1]!;
    expect(end.startSec + end.durationSec).toBeCloseTo(timeline.totalSec, 3);
    expect(timeline.clips.every((clip) => clip.durationSec <= story.editing.maxShotSec + 0.01 || clip.segment === "tight")).toBe(true);
  });

  it("builds an EDL whose clips start where the plan says, with mood music and story sound", () => {
    const built = buildCreativeEdl({ timeline, assets: shots.map((shot) => ({ shotId: shot.id, imagePath: `${shot.id}.png` })), style: story, palette: s.world.palette, width: 720, height: 1280, captionsAssPath: "c.ass", captionTiming: "measured" });
    const plan = buildLiveRenderArgs(built.edl, { partialPath: "out.mp4", preset: "veryfast", crf: 23, fontFile: "f.ttf" });
    plan.clipStartsSec.forEach((start, index) => expect(start).toBeCloseTo(timeline.clips[index]!.startSec, 2));
    expect(built.sfx.map((effect) => effect.kind)).toEqual(expect.arrayContaining(["impact", "boom", "riser"]));
    expect(built.moods.length).toBeGreaterThanOrEqual(3);
    expect(plan.applied).toEqual(expect.arrayContaining(["music:moods", "grade:cool-night", "vignette", "grain"]));
  });

  it("renders parallax layers as two inputs over one clip", () => {
    const built = buildCreativeEdl({ timeline, assets: shots.map((shot, index) => ({ shotId: shot.id, imagePath: `${shot.id}.png`, backgroundPath: index === 1 ? "bg.png" : undefined, foregroundPath: index === 1 ? "fg.png" : undefined })), style: story, palette: "", width: 720, height: 1280, captionsAssPath: "c.ass", captionTiming: "measured" });
    const plan = buildLiveRenderArgs(built.edl, { partialPath: "out.mp4", preset: "veryfast", crf: 23, fontFile: "f.ttf" });
    expect(plan.applied).toContain("parallax");
    expect(plan.args.filter((arg) => arg === "fg.png")).toHaveLength(1);
    expect(plan.args.join(" ")).toMatch(/format=rgba,scale=/);
    // The subject-removed plate is only ever drawn under its cutout; every other clip uses the full picture.
    for (const clip of built.edl.video) {
      if (clip.assetPath === "bg.png") expect(clip.layers?.foregroundPath).toBe("fg.png");
      else expect(clip.layers).toBeUndefined();
    }
    const parallaxShot = shots[1]!.id;
    const others = built.edl.video.filter((clip) => clip.id.startsWith(parallaxShot) && !clip.layers);
    for (const clip of others) expect(clip.assetPath).toBe(`${parallaxShot}.png`);
  });

  it("crossfades music moods instead of switching them", () => {
    const expression = moodScoreExpression([{ atSec: 0, mood: "intrigue" }, { atSec: 10, mood: "tension" }], 20);
    expect(expression).toContain("clip((t-10+0.75)/1.5,0,1)");
  });
});

describe("creative gate", () => {
  it("scores with evidence, carries the no-virality disclaimer and names corrections", () => {
    const s = script();
    const gate = evaluateCreativeGate({
      style: story,
      script: s,
      scriptIssues: [],
      hook: scoreHook(s.beats[0]!.narration, { topicWords: ["lighthouse"] }),
      beats: s.beats.map((beat, index) => ({ role: beat.role, emotion: beat.emotion, voiceStartSec: index * 6 + 0.15, voiceEndSec: index * 6 + 5, cps: index === 3 ? 19 : 15, speed: index === 3 ? 1.05 : 0.95 })),
      shots: [
        { id: "b1s1", beatRole: "hook", type: "close", camera: "push-in", startSec: 0, durationSec: 3, verdict: { accept: true, score: 4, reasons: [] }, promptSimilarity: 0.28, parallax: false, anchorSimilarity: null, kind: "image" },
        { id: "b2s1", beatRole: "setup", type: "wide", camera: "pan-right", startSec: 3, durationSec: 3, verdict: { accept: false, score: 0, reasons: ["looks like a poster"] }, promptSimilarity: 0.24, parallax: true, anchorSimilarity: 0.8, kind: "image" },
      ],
      captions: { lines: 20, maxCharsPerLine: 17, maxWordsPerLine: 3, maxCps: 15, linesOverCps: 0, fastAtSec: [], minLineMs: 600, emphasized: 4, centerY: 0.66, timing: "measured" },
      captionTiming: "measured",
      transitions: [{ atSec: 20, style: "dissolve" }],
      sfx: [{ kind: "boom", atSec: 12.1 }, { kind: "riser", atSec: 30.1 }],
      musicMoods: [{ atSec: 0, mood: "intrigue" }, { atSec: 12, mood: "tension" }, { atSec: 18, mood: "urgency" }],
      totalSec: 37,
      applied: ["punch-zoom", "grade:cool-night"],
    });
    expect(gate.disclaimer).toBe(CREATIVE_DISCLAIMER);
    expect(gate.disclaimer).toMatch(/not a prediction/);
    expect(gate.results).toHaveLength(9);
    expect(gate.results.every((item) => item.evidence.length > 0)).toBe(true);
    const visual = gate.results.find((item) => item.criterion === "visualDefectsAndConsistency")!;
    expect(visual.evidence.join(" ")).toMatch(/b2s1: looks like a poster/);
    expect(gate.corrections).toEqual(expect.arrayContaining([expect.objectContaining({ action: "regenerate-shots", shotIds: ["b2s1"] })]));
  });

  it("slows the beat that holds the fast caption windows instead of only rechunking", () => {
    const s = script();
    const gate = evaluateCreativeGate({
      style: story,
      script: s,
      scriptIssues: [],
      hook: scoreHook(s.beats[0]!.narration, { topicWords: ["lighthouse"] }),
      beats: s.beats.map((beat, index) => ({ role: beat.role, emotion: beat.emotion, voiceStartSec: index * 6 + 0.15, voiceEndSec: index * 6 + 5, cps: 15, speed: 0.95 })),
      shots: [],
      captions: { lines: 40, maxCharsPerLine: 16, maxWordsPerLine: 2, maxCps: 18.7, linesOverCps: 6, fastAtSec: [6.4, 7.1, 8.0, 8.9, 9.6, 31.2], minLineMs: 400, emphasized: 4, centerY: 0.66, timing: "measured" },
      captionTiming: "measured",
      transitions: [],
      sfx: [],
      musicMoods: [],
      totalSec: 37,
      applied: [],
    });
    const captions = gate.results.find((item) => item.criterion === "captionReadability")!;
    expect(captions.evidence.join(" ")).toMatch(new RegExp(`fast windows by beat: ${s.beats[1]!.role} 5`));
    expect(gate.corrections).toEqual(expect.arrayContaining([expect.objectContaining({ action: "revoice-beat", role: s.beats[1]!.role })]));
    const revoice = gate.corrections.find((item) => item.action === "revoice-beat" && item.role === s.beats[1]!.role) as { speed: number };
    expect(revoice.speed).toBeLessThan(0.95);
    expect(revoice.speed).toBeGreaterThanOrEqual(0.85);
  });
});

describe("story plan adherence", () => {
  it("flags a beat that drifts from its planned event, ignoring the character's name", () => {
    const base = script();
    const drifting: CreativeScript = {
      ...base,
      beats: base.beats.map((beat) => (beat.role === "payoff" ? { ...beat, plan: "Mara guides the cargo ship past the rocks with the mirror's beam" , narration: "Mara sat down and listened to the quiet sea for a long, long time until morning came." } : beat)),
    };
    const issue = checkCreativeScript(drifting, story).issues.find((item) => item.code === "off_plan");
    expect(issue?.beat).toBe("payoff");
    expect(issue?.fix).toMatch(/cargo ship/);
    const following: CreativeScript = {
      ...base,
      beats: base.beats.map((beat) => (beat.role === "payoff" ? { ...beat, plan: "Mara guides the cargo ship past the rocks with the mirror's beam" } : beat)),
    };
    expect(checkCreativeScript(following, story).issues.some((item) => item.code === "off_plan")).toBe(false);
  });

  it("puts the time of day into every picture prompt", () => {
    const s = { ...script(), world: { ...script().world, timeOfDay: "midnight" } };
    const shots = planStoryboard(s, story, [3.2, 7, 5, 6.5, 5, 6]);
    expect(shots.every((shot) => shot.prompt.includes("at night"))).toBe(true);
  });
});

describe("focus and payoff checks", () => {
  it("rejects a frame only when it is soft everywhere and CLIP also reads it as low quality", () => {
    const soft = analysis();
    soft.pixels.maxTileSharpness = 5.5;
    soft.clip!.defects.lowQuality = 0.98;
    expect(judgeImage(soft).accept).toBe(false);
    expect(judgeImage(soft).reasons.join(" ")).toMatch(/out of focus/);
    const softButClean = analysis();
    softButClean.pixels.maxTileSharpness = 5.5;
    softButClean.clip!.defects.lowQuality = 0.6;
    expect(judgeImage(softButClean).accept).toBe(true);
  });

  it("flags a payoff that drifts to a mood instead of answering the stakes", () => {
    const drift = script({ payoff: "Mara smiled softly as a glimmer of hope settled over her heart in the quiet morning air." });
    expect(checkCreativeScript(drift, story).issues.some((issue) => issue.code === "payoff_ignores_stakes")).toBe(true);
    expect(checkCreativeScript(script(), story).issues.some((issue) => issue.code === "payoff_ignores_stakes")).toBe(false);
  });
});

describe("explainer and repetition checks", () => {
  it("flags a sentence copied into another beat", () => {
    const copied = script({ turn: "She replaced the fuse with shaking hands, but the lamp stayed dead, and then she found the brass mirror under the stairs." });
    const issue = checkCreativeScript(copied, story).issues.find((item) => item.code === "repeated_line");
    expect(issue?.severity).toBe("fix");
    expect(issue?.beat).toBe("turn");
  });

  it("treats invented history in an explainer as an unsupported claim", () => {
    const explainer = CONTENT_STYLES["curiosity-explainer"];
    const base = script();
    const s: CreativeScript = { ...base, styleId: explainer.id, beats: base.beats.map((beat) => (beat.role === "setup" ? { ...beat, narration: "Scientists missed the key for years, and the mistake could delay every mission to the red planet." } : beat)) };
    expect(checkCreativeScript(s, explainer).issues.some((item) => item.code === "unsupported_claim" && item.beat === "setup")).toBe(true);
  });
});

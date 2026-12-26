import { describe, expect, it } from "vitest";
import { chapterList } from "./package";
import { checkExplainerScript, explainerScriptSchema } from "./script";

const scene = (id: string, beat: string, narration = `${id} happens here now.`) => ({ id, beat, narration, background: "day", elements: [{ type: "man", x: 100 }] });
const parse = (scenes: unknown[], extra: object = {}) =>
  explainerScriptSchema.parse({ id: "t", title: "T", format: "short", sources: [], scenes, ...extra });
const codes = (script: ReturnType<typeof parse>) => checkExplainerScript(script).map((problem) => problem.code);

const words = "Workers wake before light and walk to the square, hoping that somebody with a field or a roof to mend will choose them today.";

describe("script formats", () => {
  it("passes beats in order and rejects missing or swapped ones", () => {
    const good = [scene("a", "hook", "Who gets picked today?"), scene("b", "answer", words), scene("c", "payoff", "Then tomorrow starts again for everyone.")];
    expect(codes(parse(good))).toEqual([]);
    expect(codes(parse([good[1], good[0], good[2]]))).toContain("beat-order");
    expect(codes(parse([good[0], good[2]]))).toContain("missing-beat");
  });

  it("rejects a long hook and a video outside the format's length", () => {
    const hook = scene("a", "hook", Array.from({ length: 30 }, (_, i) => `word${i}`).join(" "));
    expect(codes(parse([hook, scene("b", "answer", words), scene("c", "payoff")]))).toContain("long-hook");
    expect(codes(parse([scene("a", "hook"), scene("b", "answer"), scene("c", "payoff")], { format: "wage" }))).toContain("length");
  });

  it("rejects a Short that names an unknown scene", () => {
    const scenes = [scene("a", "hook"), scene("b", "answer", words), scene("c", "payoff", "Then tomorrow starts again for everyone.")];
    expect(codes(parse(scenes, { short: { title: "S", scenes: ["a", "zz"] } }))).toContain("short-cut");
  });

  it("lists chapters only when YouTube will accept them", () => {
    const marked = [{ chapter: "Start" }, { chapter: "Pay" }, { chapter: "Bread" }];
    expect(chapterList(marked, [0, 70, 150])).toBe("0:00 Start\n1:10 Pay\n2:30 Bread");
    expect(chapterList(marked, [0, 5, 150])).toBe("");
    expect(chapterList(marked.slice(0, 2), [0, 70])).toBe("");
  });
});

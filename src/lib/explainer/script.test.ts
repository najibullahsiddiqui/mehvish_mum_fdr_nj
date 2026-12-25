import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkExplainerScript, explainerScriptSchema, sourceList } from "./script";

const base = {
  id: "t",
  title: "T",
  sources: [{ id: "a", title: "A", url: "https://example.org/a", note: "n" }],
};
const scene = (id: string, narration: string, sources: string[] = []) => ({ id, narration, sources, background: "day", elements: [{ type: "man", x: 100 }] });
const check = (scenes: unknown[]) => checkExplainerScript(explainerScriptSchema.parse({ ...base, scenes }));

describe("explainer script checks", () => {
  it("blocks a figure without a source, in words or digits", () => {
    expect(check([scene("one", "He earns four coins.")])[0]?.code).toBe("unsourced-figure");
    expect(check([scene("one", "He earns 4 coins.")])[0]?.code).toBe("unsourced-figure");
    expect(check([scene("one", "He earns four coins.", ["a"])])).toEqual([]);
  });

  it("blocks unknown sources and repeated phrases", () => {
    expect(check([scene("one", "Hello there.", ["zz"])]).map((p) => p.code)).toContain("unknown-source");
    const line = "The doctor focuses the old telescope again.";
    expect(check([scene("one", line), scene("two", line)]).map((p) => p.code)).toEqual(["repeated-phrase"]);
  });

  it("accepts the shipped Rome pilot and lists only used sources", () => {
    const script = explainerScriptSchema.parse(JSON.parse(readFileSync("content/explainers/rome-days-wage-pilot.json", "utf8")));
    expect(checkExplainerScript(script)).toEqual([]);
    expect(sourceList(script).split("\n")).toHaveLength(script.sources.length);
  });
});

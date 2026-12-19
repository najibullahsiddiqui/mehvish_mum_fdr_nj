import { describe, expect, it } from "vitest";
import { rewriteWeakBeats } from "@/lib/script/rewrite";
import { scoreScriptHeuristic } from "@/lib/script/critic";

describe("retention critic rewrite", () => {
  it("rewrites only the weak hook beat when rubric is low", () => {
    const rubric = {
      ...scoreScriptHeuristic({
        hook: "Hey guys welcome back to another video about budgeting today",
        beats: [{ name: "mechanism", text: "Name the cost driver in one sentence." }],
      }),
      hook: 2,
    };
    const rewritten = rewriteWeakBeats({
      hook: "Hey guys welcome back to another video about budgeting",
      beats: [{ name: "mechanism", text: "Name the cost driver in one sentence." }],
      rubric,
    });
    expect(rewritten.rewrittenBeat).toBe("hook");
    expect(rewritten.hook.toLowerCase()).not.toMatch(/^hey guys/);
  });
});
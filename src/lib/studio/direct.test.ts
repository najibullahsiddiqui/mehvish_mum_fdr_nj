import { describe, expect, it } from "vitest";
import { direct, keyPhrase } from "@/lib/studio/direct";
import { requestSchema, type StudioScript } from "@/lib/studio/types";

const script: StudioScript = {
  title: "Roman aqueduct",
  titleOptions: [],
  logline: "",
  hookOptions: [],
  sources: [],
  lines: [
    { id: "s1", beat: "Hook", narration: "How did a city get water without a single pump?", emotion: "intrigue", visual: "a city", sourceIds: [], origin: "written" },
    { id: "s2", beat: "History", narration: "The people paid no coin for water from the public fountain.", emotion: "wonder", visual: "fountain", sourceIds: [], origin: "written" },
  ],
};

describe("direct", () => {
  it("draws what the line talks about, without any topic-specific code", () => {
    const request = requestSchema.parse({ topic: "Roman aqueduct", platform: "youtube_long", category: "history", style: "stick", durationSec: 300 });
    const scenes = direct(script, request);
    expect(scenes[1]!.elements.map((element) => element.type)).toEqual(expect.arrayContaining(["crowd", "coins", "amphora"]));
    expect(scenes[1]!.transition).not.toBe("cut");
  });

  it("asks the image model for picture styles", () => {
    const request = requestSchema.parse({ topic: "Roman aqueduct", platform: "youtube_shorts", category: "history", style: "historical", durationSec: 40 });
    expect(direct(script, request)[0]!.imagePrompt).toContain("oil painting");
  });

  it("shows a figure as the on-screen phrase", () => {
    expect(keyPhrase("It was built in 312 BC by a censor.")).toBe("312 BC");
  });
});

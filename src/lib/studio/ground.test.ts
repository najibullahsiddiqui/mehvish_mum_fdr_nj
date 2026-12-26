import { describe, expect, it } from "vitest";
import { lineProblems, speakable, ungrounded } from "@/lib/studio/ground";

const source = "The Aqua Appia was the first Roman aqueduct, built in 312 BC by the censor Appius Claudius Caecus.";

describe("ungrounded", () => {
  it("accepts a retelling that keeps the source's numbers and names", () => {
    expect(ungrounded("Rome got its first aqueduct in 312 BC, thanks to Appius Claudius.", source)).toEqual([]);
  });

  it("catches an invented year and name", () => {
    expect(ungrounded("The work of Julius Caesar began in 95 BC.", source).sort()).toEqual(["95", "Caesar", "Julius"]);
  });
});

describe("source sentences", () => {
  it("drops citation marks and nested brackets before reading aloud", () => {
    expect(speakable("The Aqua Appia (Latin: Aqua (first)) was built [3] in 312 BC .")).toBe("The Aqua Appia was built in 312 BC.");
  });

  it("flags repetition and unfinished lines", () => {
    expect(lineProblems("It was the first Roman aqueduct, built in", source, [source])).toEqual(["incomplete sentence", "repeats an earlier line"]);
  });
});

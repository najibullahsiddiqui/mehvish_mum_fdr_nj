import { describe, expect, it } from "vitest";
import { topicFromDirectorPrompt } from "@/lib/director/topic";

describe("director topic extraction", () => {
  it("pulls the subject from the Creative Director example prompt", () => {
    expect(
      topicFromDirectorPrompt(
        "Create an original 45-second engaging YouTube Short about why humans procrastinate, using an emotional hook, cinematic storytelling, natural narration and dynamic captions.",
      ),
    ).toBe("why humans procrastinate");
  });

  it("keeps a plain topic when the prompt is already a subject", () => {
    expect(topicFromDirectorPrompt("Why unfinished work keeps returning")).toBe("Why unfinished work keeps returning");
  });
});

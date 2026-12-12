import { describe, expect, it } from "vitest";
import { composeQwenKeyframePrompt, primaryKeyframeCharacter, usesQwenKeyframe, validateQwenKeyframeReferences } from "@/lib/random-rooms/keyframe-planning";

describe("Qwen keyframe planning", () => {
  it("anchors room and character roles explicitly", () => {
    const prompt = composeQwenKeyframePrompt({
      shotPrompt: "Rex enters the lab and looks at the console.",
      visualDescription: "Moody sci-fi lighting.",
      cameraFraming: "medium shot",
      continuityNotes: "Keep Rex's jacket unchanged.",
    });

    expect(prompt).toContain("image_1 as the room/background canvas");
    expect(prompt).toContain("image_2 as the character identity reference");
    expect(prompt).toContain("Rex enters the lab");
    expect(prompt).toContain("medium shot");
    expect(prompt).toContain("Keep Rex's jacket unchanged");
  });

  it("blocks GPU submission when either required primary reference is missing", () => {
    expect(validateQwenKeyframeReferences({ roomReferencePath: null, characterReferencePath: "/tmp/rex.png" }))
      .toEqual(["primary room reference"]);
    expect(validateQwenKeyframeReferences({ roomReferencePath: "/tmp/room.png", characterReferencePath: null }))
      .toEqual(["primary character reference"]);
    expect(validateQwenKeyframeReferences({ roomReferencePath: "/tmp/room.png", characterReferencePath: "/tmp/rex.png" }))
      .toEqual([]);
  });
});

it("limits reference edits to the selected ComfyUI template", () => {
  const path = "workflows/creatorpilot_qwen_keyframe_v1.api.json";
  expect(usesQwenKeyframe("comfyui", path)).toBe(true);
  expect(usesQwenKeyframe("runpod-serverless", path)).toBe(false);
  expect(usesQwenKeyframe("comfyui", "custom.json")).toBe(false);
});

it("prefers the shot speaker, then scene speaker, then assignment", () => {
  const lines = [{ shotId: null, characterId: "a" }, { shotId: "s", characterId: "b" }];
  const cast = [{ characterId: "c" }];
  expect(primaryKeyframeCharacter("s", lines, cast)).toBe("b");
  expect(primaryKeyframeCharacter("other", lines, cast)).toBe("a");
  expect(primaryKeyframeCharacter("s", [], cast)).toBe("c");
  expect(primaryKeyframeCharacter("s", [], [])).toBeUndefined();
});

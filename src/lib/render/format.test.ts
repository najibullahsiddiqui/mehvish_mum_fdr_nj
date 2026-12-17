import { describe, expect, it } from "vitest";
import { dimensionsForAspect, fixtureDimensions } from "@/lib/render/format";

describe("render format dimensions", () => {
  it("keeps shorts vertical and long-form landscape", () => {
    expect(dimensionsForAspect("9:16")).toEqual({ format: "short", aspectRatio: "9:16", width: 1080, height: 1920 });
    expect(dimensionsForAspect("16:9")).toEqual({ format: "long", aspectRatio: "16:9", width: 1920, height: 1080 });
  });

  it("does not reuse a vertical env size for a landscape episode", () => {
    expect(dimensionsForAspect("16:9", { width: 1080, height: 1920 })).toEqual({
      format: "long",
      aspectRatio: "16:9",
      width: 1920,
      height: 1080,
    });
  });

  it("uses smaller original fixture frames with the same aspects", () => {
    expect(fixtureDimensions("short")).toMatchObject({ aspectRatio: "9:16", width: 360, height: 640 });
    expect(fixtureDimensions("long")).toMatchObject({ aspectRatio: "16:9", width: 640, height: 360 });
  });
});

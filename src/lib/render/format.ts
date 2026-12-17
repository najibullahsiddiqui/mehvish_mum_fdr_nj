export type RenderFormat = "short" | "long";

export type RenderDimensions = {
  format: RenderFormat;
  aspectRatio: "9:16" | "16:9";
  width: number;
  height: number;
};

export function dimensionsForAspect(
  aspectRatio: string,
  envSize?: { width: number; height: number },
): RenderDimensions {
  if (aspectRatio === "16:9") {
    if (envSize && envSize.width > envSize.height) {
      return { format: "long", aspectRatio: "16:9", width: envSize.width, height: envSize.height };
    }
    return { format: "long", aspectRatio: "16:9", width: 1920, height: 1080 };
  }

  if (envSize && envSize.height > envSize.width) {
    return { format: "short", aspectRatio: "9:16", width: envSize.width, height: envSize.height };
  }
  return { format: "short", aspectRatio: "9:16", width: 1080, height: 1920 };
}

export function fixtureDimensions(format: RenderFormat): RenderDimensions {
  if (format === "long") {
    return { format: "long", aspectRatio: "16:9", width: 640, height: 360 };
  }
  return { format: "short", aspectRatio: "9:16", width: 360, height: 640 };
}

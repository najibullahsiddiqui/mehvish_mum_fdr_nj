/** The studio's request, script and storyboard shapes. Everything here is data: a new topic needs no code. */
import { z } from "zod";

export const PLATFORMS = {
  youtube_long: { label: "YouTube long video", width: 1920, height: 1080, minSec: 120, maxSec: 600, defaultSec: 300 },
  youtube_shorts: { label: "YouTube Short", width: 1080, height: 1920, minSec: 20, maxSec: 60, defaultSec: 45 },
  instagram_reel: { label: "Instagram Reel", width: 1080, height: 1920, minSec: 20, maxSec: 90, defaultSec: 45 },
} as const;

export const CATEGORIES = {
  explainer: { label: "Educational explainer", factual: true },
  history: { label: "Historical storytelling", factual: true },
  story: { label: "Animated story", factual: false },
  comedy: { label: "Comedy sketch", factual: false },
  random_rooms: { label: "Random Rooms episode", factual: false },
} as const;

/** animated: every frame is drawn. picture: a local model paints stills that the camera moves over. */
export const STYLES = {
  stick: { label: "Stick-figure animation", kind: "animated", look: "" },
  infographic: { label: "Infographic", kind: "animated", look: "" },
  puppet: { label: "Character puppets (Random Rooms cast)", kind: "animated", look: "" },
  cinematic: { label: "Cinematic illustration", kind: "picture", look: "cinematic illustration, dramatic light, detailed, no text" },
  documentary: { label: "Documentary", kind: "picture", look: "documentary photograph, natural light, realistic, no text" },
  historical: { label: "Historical illustration", kind: "picture", look: "historical oil painting, period detail, warm light, no text" },
  cartoon: { label: "Cartoon", kind: "picture", look: "flat colorful cartoon illustration, clean outlines, no text" },
} as const;

export type PlatformId = keyof typeof PLATFORMS;
export type CategoryId = keyof typeof CATEGORIES;
export type StyleId = keyof typeof STYLES;

const keys = <T extends object>(value: T) => Object.keys(value) as [keyof T & string, ...Array<keyof T & string>];

export const requestSchema = z
  .object({
    topic: z.string().trim().min(3).max(200),
    platform: z.enum(keys(PLATFORMS)),
    category: z.enum(keys(CATEGORIES)),
    style: z.enum(keys(STYLES)),
    language: z.literal("en").default("en"),
    durationSec: z.number().int().min(20).max(600),
    voice: z.string().regex(/^[a-z]{2}_[a-z]+$/).default("am_fenrir"),
    speed: z.number().min(0.7).max(1.2).default(0.92),
    audience: z.string().max(200).default("curious adults"),
    /** autonomous runs to the end; approval pauses once the storyboard is ready for review. */
    mode: z.enum(["autonomous", "approval"]).default("autonomous"),
  })
  .superRefine((value, context) => {
    const platform = PLATFORMS[value.platform];
    if (value.durationSec < platform.minSec || value.durationSec > platform.maxSec) {
      context.addIssue({ code: "custom", path: ["durationSec"], message: `${platform.label} takes ${platform.minSec} to ${platform.maxSec} seconds.` });
    }
    if (value.category === "random_rooms" && value.style !== "puppet") {
      context.addIssue({ code: "custom", path: ["style"], message: "Random Rooms is made with character puppets." });
    }
    if (value.style === "puppet" && value.category !== "random_rooms") {
      context.addIssue({ code: "custom", path: ["style"], message: "Puppets need a character cast; only Random Rooms has one so far." });
    }
  });

export type StudioRequest = z.infer<typeof requestSchema>;

export type SourceRef = { id: string; title: string; url: string; license: string };

export type ScriptLine = {
  id: string;
  beat: string;
  narration: string;
  speaker?: string;
  emotion: string;
  /** What the picture should show, in plain words. */
  visual: string;
  /** A two or three word heading for the screen. */
  caption?: string;
  sourceIds: string[];
  /** How the line was made, so a reader can tell a rewrite from a quotation. */
  origin: "written" | "source-sentence";
};

export type StudioScript = {
  title: string;
  titleOptions: string[];
  logline: string;
  hookOptions: string[];
  lines: ScriptLine[];
  sources: SourceRef[];
};

export type Element = { type: string; x: number; y?: number; [key: string]: unknown };

export type StoryboardScene = {
  id: string;
  beat: string;
  narration: string;
  speaker?: string;
  voice: string;
  speed: number;
  environment: string;
  characters: string[];
  framing: "wide" | "medium" | "close";
  camera: "none" | "in" | "out" | "left" | "right";
  animation: string;
  transition: "cut" | "fade" | "slide";
  onScreenText: string;
  sfx: "none" | "whoosh" | "pop" | "impact" | "riser";
  mood: "intrigue" | "tension" | "urgency" | "wonder" | "warmth" | "playful";
  /** Drawn scenes: a sky name and elements. */
  background: string;
  elements: Element[];
  /** Picture scenes: what the local image model is asked to paint. */
  imagePrompt?: string;
  /** Bumped to force a new picture or a new take for one scene. */
  seed: number;
};

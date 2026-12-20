/**
 * Original content styles. Each style is a complete creative recipe: the story beats a script must hit,
 * how pictures look, how the camera, captions, voice, music and sound behave on each emotional beat.
 * The same workflow serves every style, so a new style is data, not a new pipeline.
 */

export const BEAT_ROLES = ["hook", "setup", "stakes", "escalation", "turn", "payoff", "button"] as const;
export type BeatRole = (typeof BEAT_ROLES)[number];

export const EMOTIONS = ["intrigue", "tension", "urgency", "wonder", "relief", "humor", "warmth"] as const;
export type Emotion = (typeof EMOTIONS)[number];

export const SHOT_TYPES = ["wide", "medium", "close", "insert", "reaction", "cutaway"] as const;
export type ShotType = (typeof SHOT_TYPES)[number];

export type CameraIntent = "push-in" | "pull-out" | "pan-left" | "pan-right" | "rise" | "shake" | "snap-zoom" | "static";

export type BeatSpec = {
  role: BeatRole;
  /** What the beat must do for the viewer, given to the writer and checked afterwards. */
  purpose: string;
  minWords: number;
  maxWords: number;
  emotion: Emotion;
};

export type CaptionLook = {
  /** Font family name as installed on Windows. */
  font: string;
  fontSize: number;
  /** ASS colours, &HBBGGRR. */
  textColor: string;
  activeColor: string;
  emphasisColor: string;
  outline: number;
  /** Opaque box behind each line instead of an outline. */
  boxed: boolean;
  /** Vertical position of the caption block, as a fraction of the frame height from the top. */
  centerY: number;
  maxWordsPerLine: number;
  maxCharsPerLine: number;
  /** Pop animation length in ms when a line appears; 0 for none. */
  popMs: number;
};

export type ContentStyle = {
  id: "story-thriller" | "curiosity-explainer" | "comedy-sketch";
  label: string;
  description: string;
  /** Fiction must be labeled fiction everywhere it is published. */
  fiction: boolean;
  /** Facts carry a claim ledger and are checked against it. */
  factual: boolean;
  beats: BeatSpec[];
  wordBudget: { min: number; max: number };
  visual: {
    /** Picture style words. Positive words only: the image model cannot read "no ...". */
    look: string;
    lightingByEmotion: Record<Emotion, string>;
  };
  voice: { kokoroVoice: string; speedByEmotion: Record<Emotion, number> };
  captions: CaptionLook;
  editing: {
    maxShotSec: number;
    minShotSec: number;
    cameraByEmotion: Record<Emotion, CameraIntent[]>;
    /** Share of beats that get an extra cutaway or reaction shot when the line is long enough. */
    cutawayAfterSec: number;
  };
  music: { gainDb: number };
};

const neutralLighting: Record<Emotion, string> = {
  intrigue: "low key light, deep shadows, a single warm practical light",
  tension: "hard side light, cold blue shadows, high contrast",
  urgency: "flickering light, harsh contrast, motion in the air",
  wonder: "soft glowing light, gentle haze, luminous highlights",
  relief: "warm golden light, soft shadows",
  humor: "bright even light, saturated colours",
  warmth: "warm sunset light, soft bokeh",
};

export const CONTENT_STYLES: Record<ContentStyle["id"], ContentStyle> = {
  "story-thriller": {
    id: "story-thriller",
    label: "Story short (original fiction)",
    description: "A tight original story: a hook that opens a question, real stakes, two turns of escalation and a payoff that answers the hook.",
    fiction: true,
    factual: false,
    beats: [
      { role: "hook", purpose: "Open a question the viewer needs answered, in one complete sentence with a concrete detail.", minWords: 7, maxWords: 16, emotion: "intrigue" },
      { role: "setup", purpose: "Who, where, and what normal looked like, in concrete images.", minWords: 22, maxWords: 32, emotion: "intrigue" },
      { role: "stakes", purpose: "What can be lost and by when.", minWords: 18, maxWords: 28, emotion: "tension" },
      { role: "escalation", purpose: "A concrete attempt fails and things get worse: an action, then what goes wrong.", minWords: 24, maxWords: 34, emotion: "urgency" },
      { role: "turn", purpose: "A surprising discovery or decision that changes the situation.", minWords: 18, maxWords: 28, emotion: "wonder" },
      { role: "payoff", purpose: "Resolve the hook's question with a satisfying, specific image; call back to the hook.", minWords: 18, maxWords: 30, emotion: "relief" },
    ],
    wordBudget: { min: 120, max: 165 },
    visual: {
      look: "cinematic film still, 35mm photograph, anamorphic lens, shallow depth of field, film grain, dramatic composition",
      lightingByEmotion: neutralLighting,
    },
    voice: { kokoroVoice: "am_michael", speedByEmotion: { intrigue: 0.95, tension: 0.95, urgency: 1.05, wonder: 0.95, relief: 0.92, humor: 1, warmth: 0.93 } },
    captions: { font: "Arial Black", fontSize: 58, textColor: "&H00FFFFFF", activeColor: "&H0000D7FF", emphasisColor: "&H004A6BFF", outline: 5, boxed: false, centerY: 0.66, maxWordsPerLine: 3, maxCharsPerLine: 18, popMs: 110 },
    editing: {
      maxShotSec: 4.2,
      minShotSec: 1.6,
      cameraByEmotion: { intrigue: ["push-in", "pan-right"], tension: ["push-in", "shake"], urgency: ["shake", "snap-zoom", "pan-left"], wonder: ["rise", "pull-out"], relief: ["pull-out", "pan-right"], humor: ["snap-zoom"], warmth: ["pull-out"] },
      cutawayAfterSec: 3.2,
    },
    music: { gainDb: -20 },
  },
  "curiosity-explainer": {
    id: "curiosity-explainer",
    label: "Curiosity explainer (checked facts)",
    description: "One surprising question, answered step by step with checked facts, ending on the satisfying reason.",
    fiction: false,
    factual: true,
    beats: [
      { role: "hook", purpose: "A surprising, true observation phrased as a question or open loop.", minWords: 7, maxWords: 16, emotion: "intrigue" },
      { role: "setup", purpose: "Why the obvious answer is wrong or incomplete.", minWords: 20, maxWords: 32, emotion: "intrigue" },
      { role: "stakes", purpose: "Why it matters to the viewer, concretely.", minWords: 12, maxWords: 26, emotion: "tension" },
      { role: "escalation", purpose: "The first part of the real mechanism, with one vivid comparison.", minWords: 22, maxWords: 34, emotion: "wonder" },
      { role: "turn", purpose: "The surprising detail that makes it click.", minWords: 18, maxWords: 30, emotion: "wonder" },
      { role: "payoff", purpose: "Answer the hook in one memorable line and leave a takeaway.", minWords: 12, maxWords: 26, emotion: "warmth" },
    ],
    wordBudget: { min: 118, max: 165 },
    visual: {
      look: "highly detailed scientific illustration, cinematic macro photograph, clean dark background, glowing rim light, crisp focus",
      lightingByEmotion: { ...neutralLighting, intrigue: "dramatic rim light on a dark background", wonder: "luminous glow, sparkling particles" },
    },
    voice: { kokoroVoice: "af_heart", speedByEmotion: { intrigue: 0.98, tension: 0.96, urgency: 1.02, wonder: 0.95, relief: 0.95, humor: 1, warmth: 0.94 } },
    captions: { font: "Arial", fontSize: 50, textColor: "&H00FFFFFF", activeColor: "&H00FFE14D", emphasisColor: "&H0047D8FF", outline: 0, boxed: true, centerY: 0.7, maxWordsPerLine: 4, maxCharsPerLine: 22, popMs: 80 },
    editing: {
      maxShotSec: 4.6,
      minShotSec: 1.8,
      cameraByEmotion: { intrigue: ["push-in"], tension: ["push-in", "pan-left"], urgency: ["snap-zoom"], wonder: ["rise", "pull-out", "pan-right"], relief: ["pull-out"], humor: ["snap-zoom"], warmth: ["pull-out", "pan-right"] },
      cutawayAfterSec: 3.6,
    },
    music: { gainDb: -21 },
  },
  "comedy-sketch": {
    id: "comedy-sketch",
    label: "Comedy sketch (Random Rooms)",
    description: "Two characters, one escalating misunderstanding, a reaction beat and a payoff that flips the setup.",
    fiction: true,
    factual: false,
    beats: [
      { role: "hook", purpose: "An absurd problem stated in one line.", minWords: 5, maxWords: 14, emotion: "humor" },
      { role: "setup", purpose: "The straight character's plan.", minWords: 8, maxWords: 24, emotion: "humor" },
      { role: "escalation", purpose: "The other character makes it worse, confidently.", minWords: 8, maxWords: 26, emotion: "urgency" },
      { role: "turn", purpose: "Reaction beat: a pause and a deadpan look.", minWords: 2, maxWords: 12, emotion: "humor" },
      { role: "payoff", purpose: "The twist that flips the setup.", minWords: 6, maxWords: 22, emotion: "humor" },
      { role: "button", purpose: "One last tag line.", minWords: 2, maxWords: 12, emotion: "warmth" },
    ],
    wordBudget: { min: 45, max: 120 },
    visual: {
      look: "stylized 3d animated film still, soft global illumination, rounded shapes, vibrant colours, expressive",
      lightingByEmotion: { ...neutralLighting, humor: "bright cheerful light, saturated colours", urgency: "bright light, comic dramatic shadows" },
    },
    voice: { kokoroVoice: "am_puck", speedByEmotion: { intrigue: 1, tension: 1, urgency: 1.08, wonder: 1, relief: 0.98, humor: 1.02, warmth: 0.96 } },
    captions: { font: "Arial Black", fontSize: 54, textColor: "&H00FFFFFF", activeColor: "&H0000E1FF", emphasisColor: "&H00FF9B3D", outline: 5, boxed: false, centerY: 0.72, maxWordsPerLine: 3, maxCharsPerLine: 18, popMs: 140 },
    editing: {
      maxShotSec: 3.6,
      minShotSec: 1.2,
      cameraByEmotion: { intrigue: ["push-in"], tension: ["push-in"], urgency: ["shake", "snap-zoom"], wonder: ["rise"], relief: ["pull-out"], humor: ["snap-zoom", "static", "push-in"], warmth: ["pull-out"] },
      cutawayAfterSec: 2.6,
    },
    music: { gainDb: -21 },
  },
};

export function resolveStyle(id: string | undefined | null): ContentStyle {
  return CONTENT_STYLES[(id ?? "") as ContentStyle["id"]] ?? CONTENT_STYLES["story-thriller"];
}

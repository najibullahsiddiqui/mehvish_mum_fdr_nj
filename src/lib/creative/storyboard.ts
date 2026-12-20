import { words, type CreativeBeat, type CreativeScript } from "@/lib/creative/script-check";
import type { CameraIntent, ContentStyle, Emotion, ShotType } from "@/lib/creative/styles";

/**
 * Shot-level storyboard. Each beat of narration gets one or more shots that show what the line says:
 * the beat's own picture first, then a cutaway (a detail of the subject) or a reaction close-up when
 * the line runs long. Prompts use positive words only, because the image model reads "no text" as
 * "text". The world's setting, palette and character looks repeat in every prompt for consistency.
 */

export type StoryboardShot = {
  id: string;
  beatIndex: number;
  beatRole: CreativeBeat["role"];
  type: ShotType;
  emotion: Emotion;
  camera: CameraIntent;
  /** What the narration says during this shot, for the report and the gate. */
  narration: string;
  /** What the picture must show, without style words: compared with the picture by CLIP. */
  matchText: string;
  prompt: string;
  simplePrompt: string;
  /** Wide and medium shots of the main setting reuse the first such picture as their anchor. */
  anchor: "environment" | null;
  /** Share of the beat's spoken time this shot holds. */
  weight: number;
  seed: number;
  /** Speaker on screen, for dialogue styles. */
  speaker?: string;
};

const SHOT_PHRASE: Record<ShotType, string> = {
  wide: "wide establishing shot of",
  medium: "medium shot of",
  close: "close-up of",
  insert: "extreme close-up detail of",
  reaction: "close-up of the face of",
  cutaway: "atmospheric shot of",
};

function clean(value: string) {
  return value.replace(/[[\]{}"#*_`]/g, " ").replace(/\b(text|sign|signs|letters|words|caption|logo|poster|title)\b/gi, " ").replace(/\s+/g, " ").trim();
}

function characterLooks(script: CreativeScript, subject: string) {
  const lower = subject.toLowerCase();
  return script.world.characters
    .filter((character) => character.look && (lower.includes(character.name.toLowerCase()) || /\b(he|she|man|woman|keeper|girl|boy|person|protagonist|child|father|mother)\b/i.test(subject)))
    .map((character) => `${character.name.split(" ")[0]} (${clean(character.look)})`);
}

/** Shot sizes that suit each story role, best first. */
const ROLE_SHOT: Record<CreativeBeat["role"], ShotType[]> = {
  hook: ["close", "insert", "medium"],
  setup: ["wide", "medium"],
  stakes: ["medium", "close", "insert"],
  escalation: ["medium", "insert", "wide"],
  turn: ["insert", "close", "medium"],
  payoff: ["wide", "medium"],
  button: ["reaction", "medium"],
};

/** Camera angles rotated across shots so faces are not all seen straight on. */
const ANGLES = ["three-quarter view", "low angle", "profile view from the side", "over-the-shoulder view", "high angle looking down", "seen from behind, looking ahead"];

function withoutNames(text: string, script: CreativeScript) {
  let out = text;
  for (const character of script.world.characters) {
    const first = character.name.split(" ")[0];
    if (!first) continue;
    const kind = `a person (${clean(character.look).slice(0, 48)})`;
    out = out.replace(new RegExp(`\\b${first}('s)?\\b`, "gi"), (_, possessive) => (possessive ? `${kind}'s` : kind));
  }
  return out;
}

function timeWords(time: string | undefined) {
  const value = (time ?? "").toLowerCase();
  if (!value) return "";
  if (/night|midnight|dark/.test(value)) return "at night, dark sky, artificial light only";
  if (/dusk|sunset|evening/.test(value)) return "at dusk, low orange sun";
  if (/dawn|sunrise/.test(value)) return "at dawn, pale early light";
  return `in the ${value.replace(/[^a-z ]/g, "").trim()}`;
}

function hash(value: string) {
  let h = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    h ^= value.charCodeAt(index);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 2_000_000_000;
}

/** Estimated spoken seconds for a beat before it is voiced (about 2.6 words a second). */
export function estimateSpokenSec(text: string) {
  return words(text).length / 2.6;
}

function cutawayFor(beat: CreativeBeat): { type: ShotType; subject: string; action: string } {
  if (beat.speaker) return { type: "reaction", subject: beat.speaker, action: beat.emotion === "humor" ? "with a deadpan stare" : "reacting" };
  // A detail of the subject or the object in the line: hands, the object itself, or the place.
  const object = beat.visual.subject.split(/,| and /)[1]?.trim() || beat.visual.subject;
  if (beat.emotion === "tension" || beat.emotion === "urgency") return { type: "insert", subject: object, action: beat.visual.action || "in tense detail" };
  if (beat.emotion === "wonder" || beat.emotion === "relief" || beat.emotion === "warmth") return { type: "wide", subject: beat.visual.setting || object, action: "" };
  return { type: "insert", subject: object, action: beat.visual.action };
}

export function planStoryboard(script: CreativeScript, style: ContentStyle, spokenSec?: number[]): StoryboardShot[] {
  const shots: StoryboardShot[] = [];
  const settingWords = new Set(words(script.world.setting.toLowerCase()).filter((word) => word.length > 3));
  let cameraTurn = 0;
  script.beats.forEach((beat, beatIndex) => {
    const seconds = spokenSec?.[beatIndex] ?? estimateSpokenSec(beat.narration);
    const count = Math.max(1, Math.min(3, Math.ceil(seconds / style.editing.maxShotSec), seconds >= style.editing.cutawayAfterSec ? 2 : 1));
    // Shot size follows the story role unless the writer's choice differs from the previous beat:
    // the small writer model tends to ask for a close-up every time (session 3, 8 near-identical portraits).
    const previousMain = shots.filter((shot) => shot.beatIndex === beatIndex - 1)[0]?.type;
    const mainType = beat.visual.shot !== previousMain ? beat.visual.shot : ROLE_SHOT[beat.role].find((type) => type !== previousMain) ?? beat.visual.shot;
    const plans: Array<{ type: ShotType; subject: string; action: string; setting: string }> = [{ type: mainType, subject: beat.visual.subject, action: beat.visual.action, setting: beat.visual.setting || script.world.setting }];
    if (count >= 2) {
      const cut = cutawayFor(beat);
      plans.push({ ...cut, setting: beat.visual.setting || script.world.setting });
    }
    if (count >= 3) plans.push({ type: beat.visual.shot === "wide" ? "close" : "wide", subject: beat.visual.subject, action: beat.visual.action, setting: beat.visual.setting || script.world.setting });
    const sentencesInBeat = beat.narration.split(/(?<=[.!?])\s+/);
    plans.forEach((plan, shotIndex) => {
      const subject = clean(plan.subject || script.world.setting);
      const action = clean(plan.action);
      const setting = clean(plan.setting);
      const looks = characterLooks(script, `${plan.subject} ${beat.speaker ?? ""}`);
      const lighting = style.visual.lightingByEmotion[beat.emotion];
      // The time of day goes into every picture (the image model defaults to daylight otherwise).
      const time = timeWords(script.world.timeOfDay);
      // CLIP cannot know who "Eli" is: the text it compares with names people by how they look.
      const matchText = [`${SHOT_PHRASE[plan.type]} ${withoutNames(subject, script)}`, withoutNames(action, script), setting && `in ${setting}`].filter(Boolean).join(" ");
      const angle = ANGLES[(shots.length + shotIndex) % ANGLES.length]!;
      const prompt = [style.visual.look, `${SHOT_PHRASE[plan.type]} ${subject}`, action, setting && `in ${setting}`, time, plan.type === "insert" || plan.type === "wide" ? "" : angle, looks.length ? looks.join(", ") : "", lighting, script.world.palette && `${clean(script.world.palette)} colour palette`, "one clear subject, full frame"].filter(Boolean).join(", ");
      const simplePrompt = [style.visual.look, `${SHOT_PHRASE[plan.type]} ${subject}`, setting && `in ${setting}`, time, lighting].filter(Boolean).join(", ");
      const options = style.editing.cameraByEmotion[beat.emotion];
      const camera = options[(cameraTurn += 1) % options.length]!;
      const sameSetting = words(setting.toLowerCase()).some((word) => settingWords.has(word));
      shots.push({
        id: `b${beatIndex + 1}s${shotIndex + 1}`,
        beatIndex,
        beatRole: beat.role,
        type: plan.type,
        emotion: beat.emotion,
        camera: beatIndex === 0 && shotIndex === 0 ? "push-in" : camera,
        narration: count > 1 ? sentencesInBeat.slice(Math.floor((shotIndex * sentencesInBeat.length) / count), Math.floor(((shotIndex + 1) * sentencesInBeat.length) / count) || undefined).join(" ") || beat.narration : beat.narration,
        matchText: matchText.slice(0, 280),
        prompt: prompt.slice(0, 600),
        simplePrompt: simplePrompt.slice(0, 400),
        anchor: (plan.type === "wide" || plan.type === "medium") && sameSetting ? "environment" : null,
        weight: count === 1 ? 1 : shotIndex === 0 ? 0.55 : 0.45 / (count - 1),
        seed: hash(`${script.title}:${beatIndex}:${shotIndex}`),
        speaker: beat.speaker,
      });
    });
  });
  return shots;
}

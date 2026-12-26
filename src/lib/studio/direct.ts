/**
 * The director: turns script lines into a storyboard for the chosen style. Pure and rule based, so the
 * same script always gives the same plan and a new topic needs no code. Drawn styles pick elements from
 * the words of each line; picture styles build a prompt for the local image model.
 */
import { words } from "@/lib/creative/script-check";
import { PLATFORMS, STYLES, type Element, type StoryboardScene, type StudioRequest, type StudioScript } from "@/lib/studio/types";

export type Puppet = { name: string; voice: string; imagePath: string; room?: string };

const SPEAKER_VOICES = ["am_puck", "bf_emma", "am_michael", "af_heart"];
const SKIES = ["parchment", "day", "dawn", "dusk"] as const;

/** Word in the line to the drawing that stands for it. Order matters: the first hits are drawn. */
const PROPS: Array<[RegExp, string]> = [
  [/\b(coin|money|price|paid|pay|wage|cost|tax|gold|silver|wealth|rich)\w*/i, "coins"],
  [/\b(bread|food|grain|wheat|eat|meal|feast|harvest)\w*/i, "bread"],
  [/\b(wine|drink|oil|jar|water)\w*/i, "amphora"],
  [/\b(book|wrote|writ|record|law|letter|document|text|treaty|invent|scholar)\w*/i, "scroll"],
  [/\b(temple|church|monument|palace|senate|column|pyramid|cathedral)\w*/i, "temple"],
  [/\b(house|home|city|town|village|building|apartment|factory)\w*/i, "house"],
  [/\b(market|shop|trade|merchant|sell|bought)\w*/i, "stall"],
  [/\b(forest|tree|farm|field|garden|nature|land)\w*/i, "tree"],
  [/\b(fire|burn|volcano|erupt|heat|furnace)\w*/i, "fire"],
  [/\b(night|lamp|candle|oil lamp)\w*/i, "lamp"],
  [/\b(black hole|galaxy|orbit|singularity|event horizon)\w*/i, "vortex"],
  [/\b(planet|space|astronom|moon|universe|mars|jupiter|saturn)\w*/i, "planet"],
  [/\b(world|earth|countr|empire|global|continent|map|region)\w*/i, "globe"],
  [/\b(time|year|century|centuries|decade|hour|age|clock|first|later)\w*/i, "clock"],
  [/\b(machine|engine|system|build|built|industr|engineer|mechani|technolog)\w*/i, "gear"],
  [/\b(idea|theory|predict|discover|propos|know|learn|science|physic)\w*/i, "bulb"],
  [/\b(river|sea|ocean|wave|flood|rain|aqueduct)\w*/i, "waves"],
  [/\b(sun|day|summer|star|solar|sky)\w*/i, "sun"],
  [/\b(compare|balance|justice|weigh|equal|versus|than|court)\w*/i, "balance"],
  [/\b(sleep|bed|rest|dream|woke|wake)\w*/i, "bed"],
  [/\b(table|desk|work|craft|tool)\w*/i, "table"],
];
const CROWD = /\b(people|soldiers?|army|romans|workers|citizens|crowd|population|they|everyone|families|humans|slaves|merchants)\b/i;
const WOMAN = /\b(she|her|woman|women|queen|mother|girl|empress)\b/i;
const BIG_FIGURE = /\b\d[\d,.]*(st|nd|rd|th)?(\s*(century|BC|BCE|AD|CE|percent|%|million|billion|thousand|years|km|miles|metres|meters|feet))\b|\b\d{3,}[\d,.]*/;

const STOP = new Set("the a an of to in on at and or but for with from by is are was were be been it its this that these those as not only also than then so which who what when where how into over under most more some such their his her they them you your we our can could would will about after before because while during between through".split(" "));

/** A short on-screen phrase: a figure if the line has one, else its two or three most telling words. */
export function keyPhrase(narration: string) {
  const figure = BIG_FIGURE.exec(narration)?.[0]?.replace(/[.,]$/, "");
  if (figure) return figure.toUpperCase();
  const names = narration.replace(/^\W*\w+/, "").match(/[A-Z][a-z]+(?:[ -][A-Z][a-z]+)+/);
  if (names) return names[0].toUpperCase().slice(0, 28);
  const content = words(narration.replace(/[^A-Za-z' -]/g, " ")).filter((word) => word.length > 3 && !STOP.has(word.toLowerCase()));
  const proper = content.slice(1).filter((word) => /^[A-Z]/.test(word));
  const picked = proper.length ? proper.slice(0, 2) : [...content].sort((a, b) => b.length - a.length).slice(0, 2);
  return picked.join(" ").toUpperCase().slice(0, 28);
}

function mood(emotion: string): StoryboardScene["mood"] {
  const known = ["intrigue", "tension", "urgency", "wonder", "warmth"] as const;
  return known.find((item) => item === emotion) ?? (emotion === "humor" ? "playful" : "warmth");
}

function drawnElements(line: { narration: string; speaker?: string; caption?: string }, index: number, style: "stick" | "infographic", width: number, ground: number, speakers: string[]): Element[] {
  const portrait = width < 1200;
  const at = (fraction: number) => Math.round(width * fraction);
  const text = line.narration;
  // A heading only when there is something worth reading: a figure, a name or the writer's own words.
  const strong = BIG_FIGURE.test(text) || /^\W*\w+.*\s[A-Z][a-z]+[ -][A-Z][a-z]+/.test(text);
  const phrase = strong ? keyPhrase(text) : (line.caption?.toUpperCase() ?? "");
  const props = PROPS.filter(([pattern]) => pattern.test(text)).map(([, type]) => type).slice(0, style === "infographic" ? 3 : 2);
  const elements: Element[] = [];
  const labelY = portrait ? ground - 800 : 210;
  if (phrase) elements.push({ type: "label", text: phrase, x: at(0.5), y: labelY, size: style === "infographic" ? (portrait ? 92 : 120) : portrait ? 68 : 76, at: 0.12 });
  const place = (type: string, fraction: number, when: number): Element => {
    const element: Element = { type, x: at(fraction), at: when };
    if (type === "coins") return { ...element, count: 5, y: ground - 420, scale: portrait ? 0.7 : 0.8 };
    if (type === "bread") return { ...element, y: ground - 30, scale: 1.2 };
    if (type === "sun") return { ...element, y: portrait ? ground - 950 : 190, scale: 0.8 };
    if (type === "scroll") return { ...element, y: ground - 250, scale: portrait ? 0.8 : 1 };
    if (type === "lamp") return { ...element, y: ground - 60 };
    if (type === "temple") return { ...element, scale: 1, x: portrait ? at(0.5) : at(fraction) };
    if (type === "house" || type === "stall" || type === "balance" || type === "bed") return { ...element, scale: portrait ? 0.8 : 1 };
    return element;
  };
  if (style === "infographic") {
    const spots = [[0.5], [0.3, 0.7], [0.2, 0.5, 0.8]][Math.max(0, props.length - 1)]!;
    props.forEach((type, i) => elements.push(place(type, spots[i]!, 0.2 + i * 0.18)));
    if (!props.length) elements.push(place((["bulb", "globe", "scroll", "clock", "gear"] as const)[index % 5]!, 0.5, 0.2));
    return elements;
  }
  // Stick figures: someone who talks and moves, beside what they are talking about.
  const leftSide = index % 2 === 0;
  const actorX = props.length ? (leftSide ? 0.22 : 0.78) : 0.5;
  const speakerIndex = Math.max(0, speakers.indexOf(line.speaker ?? ""));
  if (CROWD.test(text) && !line.speaker) elements.push({ type: "crowd", x: at(props.length ? (leftSide ? 0.3 : 0.7) : 0.5), count: portrait ? 4 : 5, scale: portrait ? 0.55 : 0.65 });
  else if (speakers.length > 1) {
    speakers.slice(0, 2).forEach((name, i) => elements.push({ type: "man", x: at(i === 0 ? 0.28 : 0.72), color: i === 0 ? "red" : "blue", talking: i === speakerIndex, pose: i === speakerIndex ? "raise" : "stand", mood: i === speakerIndex ? "happy" : "flat" }));
  } else {
    elements.push({
      type: WOMAN.test(text) ? "woman" : "man",
      x: at(actorX),
      talking: true,
      pose: index % 3 === 0 ? "enter" : /[!?]$/.test(text) ? "raise" : "stand",
      mood: /\b(war|death|died|lost|poor|fail|fear|disaster|plague)\w*/i.test(text) ? "sad" : index % 2 ? "happy" : "flat",
    });
  }
  const free = actorX === 0.5 ? [0.2, 0.8] : leftSide ? [0.66, 0.86] : [0.34, 0.14];
  if (speakers.length < 2) props.forEach((type, i) => elements.push(place(type, portrait && type !== "sun" ? (leftSide ? 0.72 : 0.28) : free[i]!, 0.25 + i * 0.25)));
  return elements;
}

export function direct(script: StudioScript, request: StudioRequest, puppets: Puppet[] = []): StoryboardScene[] {
  const platform = PLATFORMS[request.platform];
  const style = STYLES[request.style];
  const ground = platform.height > platform.width ? 1330 : 850;
  const speakers = [...new Set(script.lines.map((line) => line.speaker).filter((name): name is string => Boolean(name)))];
  let section = "";
  let sectionIndex = 0;
  return script.lines.map((line, index) => {
    const newSection = line.beat !== section;
    if (newSection) sectionIndex += 1;
    section = line.beat;
    const puppet = puppets.find((item) => item.name === line.speaker);
    const voice = puppet?.voice ?? (line.speaker && speakers.length > 1 ? SPEAKER_VOICES[speakers.indexOf(line.speaker) % SPEAKER_VOICES.length]! : request.voice);
    const framing = index === 0 ? "close" : newSection ? "wide" : index % 3 === 0 ? "close" : "medium";
    const scene: StoryboardScene = {
      id: line.id,
      beat: line.beat,
      narration: line.narration,
      speaker: line.speaker,
      voice,
      speed: request.speed,
      environment: line.visual,
      characters: line.speaker ? [line.speaker] : [],
      framing,
      camera: (["in", "left", "out", "right"] as const)[index % 4]!,
      animation: "",
      transition: index === 0 ? "cut" : newSection ? (sectionIndex % 2 ? "slide" : "fade") : "cut",
      onScreenText: newSection && index > 0 && speakers.length === 0 && !/^(introduction|hook|payoff)$/i.test(line.beat) ? line.beat : "",
      sfx: index === 0 ? "impact" : line.beat === "Payoff" || line.beat === "payoff" ? "riser" : newSection ? "whoosh" : "none",
      mood: mood(line.emotion),
      background: SKIES[sectionIndex % SKIES.length]!,
      elements: [],
      seed: 1000 + index,
    };
    if (style.kind === "picture") {
      // The topic leads, or the image model draws something unrelated for an abstract line.
      scene.imagePrompt = `${request.topic.slice(0, 60)}, ${line.visual.replace(/["“”]/g, "").slice(0, 160)}, ${framing === "close" ? "close-up" : framing === "wide" ? "wide view" : "medium shot"}, ${style.look}`;
      scene.animation = `camera ${scene.camera} over a still picture`;
    } else if (request.style === "puppet") {
      const cast = puppets.slice(0, 2);
      const wide = framing !== "close";
      scene.elements = (wide ? cast : cast.filter((item) => item.name === line.speaker).slice(0, 1)).map((item, i, list) => ({
        type: "sprite",
        path: item.imagePath,
        x: Math.round(platform.width * (list.length === 1 ? 0.5 : i === 0 ? 0.28 : 0.72)),
        // The one speaking stands a little bigger.
        height: Math.round(platform.height * (list.length === 1 ? 0.5 : item.name === line.speaker ? 0.39 : 0.33)),
        talking: item.name === line.speaker,
        flip: false,
        enter: index === 0,
      }));
      scene.characters = cast.map((item) => item.name);
      scene.animation = `${line.speaker ?? "cast"} bounces and leans while speaking; others react`;
      scene.transition = index === 0 ? "cut" : newSection ? "fade" : "cut";
    } else {
      scene.elements = drawnElements(line, index, request.style as "stick" | "infographic", platform.width, ground, speakers);
      scene.animation = request.style === "stick" ? "walk in, talk, gesture; props pop in" : "figures and icons pop in one after another";
      if (request.style === "infographic") scene.background = "parchment";
    }
    return scene;
  });
}

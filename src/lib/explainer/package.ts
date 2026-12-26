/** Text that goes with a rendered explainer: chapters and the video description. */
import { sourceList, type ExplainerScript } from "@/lib/explainer/script";

const stamp = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

/** YouTube shows chapters only when there are at least three, the first at 0:00, each 10 seconds or longer. */
export function chapterList(scenes: Array<{ chapter?: string }>, starts: number[]) {
  const marks = scenes.flatMap((scene, index) => (scene.chapter ? [{ title: scene.chapter, at: starts[index] }] : []));
  const valid = marks.length >= 3 && marks[0].at === 0 && marks.every((mark, index) => index === 0 || mark.at - marks[index - 1].at >= 10);
  return valid ? marks.map((mark) => `${stamp(mark.at)} ${mark.title}`).join("\n") : "";
}

export function videoDescription(script: ExplainerScript, chapters: string) {
  const parts = [script.title, chapters && `Chapters:\n${chapters}`, `Sources:\n${sourceList(script)}`, "Drawings are made with code. The voice is synthetic."];
  return `${parts.filter(Boolean).join("\n\n")}\n`;
}

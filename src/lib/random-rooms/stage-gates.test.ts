import { expect, it } from "vitest";
import { stageIndexForEpisode, stageUnlocked } from "./stage-gates";

const stageIndexes = [0, 1, 2, 3, 4, 5, 6, 7];

function unlocked(status: string | null) {
  const episode = status === null ? null : { status };
  const current = stageIndexForEpisode(episode);
  return stageIndexes.map(index => stageUnlocked(index, current, episode));
}

it("keeps draft episodes on Plan only", () => {
  expect(unlocked("DRAFT")).toEqual([true, false, false, false, false, false, false, false]);
});

it("unlocks Voice only after the episode is marked PLANNED", () => {
  expect(unlocked("PLANNED")).toEqual([true, true, false, false, false, false, false, false]);
});

it("unlocks Review after the episode enters review and Publish only after approval", () => {
  expect(unlocked("REVIEW")).toEqual([true, true, true, true, true, true, false, false]);
  expect(unlocked("APPROVED")).toEqual([true, true, true, true, true, true, true, false]);
});

it("unlocks Analyze only after a platform placement exists", () => {
  expect(unlocked("UPLOADED")).toEqual(stageIndexes.map(() => true));
  expect(unlocked("PUBLISHED")).toEqual(stageIndexes.map(() => true));
  expect(unlocked("ANALYZED")).toEqual(stageIndexes.map(() => true));
});

it("keeps only Plan available before an episode exists", () => {
  expect(unlocked(null)).toEqual([true, false, false, false, false, false, false, false]);
});

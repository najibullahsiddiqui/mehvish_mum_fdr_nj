export function stageIndexForEpisode(episode: { status: string } | null) {
  if (!episode) return 0;
  if (episode.status === "ANALYZED" || episode.status === "PUBLISHED") return 7;
  if (episode.status === "UPLOADED" || episode.status === "SCHEDULED" || episode.status === "APPROVED") return 6;
  if (episode.status === "REVIEW") return 5;
  if (episode.status === "PLANNED") return 1;
  return 0;
}

export function stageUnlocked(stageIndex: number, currentIndex: number, episode: { status: string } | null) {
  if (!episode) return stageIndex === 0;
  // Draft episodes can only plan. Each later stage unlocks only when the
  // persisted episode state advances the current workflow checkpoint.
  if (stageIndex <= 5) return stageIndex <= currentIndex;
  const releaseReady = ["APPROVED", "UPLOADED", "SCHEDULED", "PUBLISHED", "ANALYZED"].includes(episode.status);
  if (stageIndex === 6) return releaseReady;
  if (stageIndex === 7) return ["UPLOADED", "SCHEDULED", "PUBLISHED", "ANALYZED"].includes(episode.status);
  return false;
}

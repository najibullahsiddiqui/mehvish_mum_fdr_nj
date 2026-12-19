export function planSeriesSlots(input: { seriesTitle: string; episodeCount: number; startDate: string }) {
  const start = new Date(`${input.startDate}T00:00:00.000Z`);
  return Array.from({ length: Math.max(1, input.episodeCount) }, (_, index) => {
    const day = new Date(start.getTime() + index * 7 * 24 * 60 * 60 * 1000);
    return {
      title: `${input.seriesTitle} · episode ${index + 1}`,
      scheduledOn: day.toISOString().slice(0, 10),
      note: "Local calendar draft. Publication stays manual.",
    };
  });
}

import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { SNAPSHOT_METRIC_NAMES, type SnapshotMetricName } from "@/lib/analytics/snapshots";
import { syncChannelAnalytics } from "@/lib/analytics/learning";

const YOUTUBE_VIEW_BOUNDARY = "2026-08-24";

function parseCsv(text: string) {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (!lines.length) return { headers: [] as string[], rows: [] as string[][] };
  const headers = lines[0]!.split(",").map((h) => h.trim());
  const rows = lines.slice(1).map((line) => line.split(",").map((c) => c.trim()));
  return { headers, rows };
}

function mapYouTubeColumns(headers: string[]) {
  const lower = headers.map((h) => h.toLowerCase());
  const viewsIdx = lower.findIndex((h) => h.includes("views"));
  const ctrIdx = lower.findIndex((h) => h.includes("ctr") || h.includes("click-through"));
  const engagedIdx = lower.findIndex((h) => h.includes("engaged") || h.includes("average view duration"));
  return { viewsIdx, ctrIdx, engagedIdx };
}

export async function importPerformanceCsv(input: {
  channelId: string;
  platform: "youtube" | "instagram";
  fileName: string;
  csvText: string;
}) {
  const fileHash = createHash("sha256").update(input.csvText).digest("hex");
  const existing = await prisma.performanceImport.findUnique({
    where: { channelId_fileHash: { channelId: input.channelId, fileHash } },
  });
  if (existing) return { imported: false, id: existing.id, reason: "idempotent" as const };

  const { headers, rows } = parseCsv(input.csvText);
  const boundary =
    input.platform === "youtube" && rows.some((row) => row.some((cell) => cell.includes("2026-08"))) ? YOUTUBE_VIEW_BOUNDARY : null;
  const record = await prisma.performanceImport.create({
    data: {
      channelId: input.channelId,
      fileHash,
      platform: input.platform,
      fileName: input.fileName,
      rawColumns: { headers, sampleRow: rows[0] ?? [] },
      rowCount: rows.length,
      boundary,
    },
  });

  if (input.platform === "youtube" && rows.length) {
    const { viewsIdx, ctrIdx, engagedIdx } = mapYouTubeColumns(headers);
    const metrics: Partial<Record<SnapshotMetricName, number>> = {};
    const row = rows[0]!;
    if (viewsIdx >= 0 && row[viewsIdx]) metrics.views = Number(row[viewsIdx].replace(/,/g, ""));
    if (ctrIdx >= 0 && row[ctrIdx]) metrics.impressionsCtr = Number(row[ctrIdx].replace("%", ""));
    if (engagedIdx >= 0 && row[engagedIdx]) metrics.averageViewDurationSec = Number(row[engagedIdx]);
    const snapshotMetrics = Object.fromEntries(
      SNAPSHOT_METRIC_NAMES.map((name) => [
        name,
        Object.prototype.hasOwnProperty.call(metrics, name) ? metrics[name] : undefined,
      ]),
    );
    await syncChannelAnalytics(input.channelId, {
      id: `csv-${fileHash.slice(0, 12)}`,
      fetchedAt: new Date().toISOString(),
      platform: "youtube",
      windowStart: "import",
      windowEnd: "import",
      metrics: snapshotMetrics,
    });
  }

  return { imported: true, id: record.id, boundary };
}
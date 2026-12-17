import { compareSources, type SourceItem, type SourceRights } from "./sources";

export type SnapshotRecord = {
  channelId: string;
  adapter: string;
  sourceKey: string;
  url: string | null;
  title: string;
  text: string;
  fetchedAt: string;
  rights: SourceRights;
};

function asSource(record: SnapshotRecord): SourceItem {
  return {
    id: record.sourceKey,
    url: record.url,
    title: record.title,
    text: record.text,
    fetchedAt: record.fetchedAt,
    rights: record.rights,
  };
}

/** Collapse duplicate snapshots inside one channel. Another channel keeps its own row. */
export function collapseSnapshots(records: readonly SnapshotRecord[]): SnapshotRecord[] {
  const byKey = new Map<string, SnapshotRecord>();
  for (const record of records) {
    const key = `${record.channelId}\0${record.sourceKey}`;
    const current = byKey.get(key);
    if (!current || compareSources(asSource(record), asSource(current)) < 0) {
      byKey.set(key, record);
    }
  }

  return [...byKey.values()].sort((left, right) => {
    if (left.channelId !== right.channelId) {
      return left.channelId < right.channelId ? -1 : 1;
    }
    return compareSources(asSource(left), asSource(right));
  });
}

/** Rows stored for another channel are not visible. */
export function sourcesVisibleToChannel<T extends { channelId: string }>(rows: readonly T[], channelId: string): T[] {
  return rows.filter((row) => row.channelId === channelId);
}

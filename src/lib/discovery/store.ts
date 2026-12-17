import { HttpError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { DiscoveryRejected, readPermittedAdapter, type PermittedAdapterRequest } from "@/lib/discovery/adapters";
import { fetchConfiguredRss, historySources } from "@/lib/discovery/collect";
import { scheduleGroundedSlot } from "@/lib/discovery/calendar";
import { collapseSnapshots, sourcesVisibleToChannel, type SnapshotRecord } from "@/lib/discovery/snapshots";
import { compareSources, sourceRightsSchema, type SourceItem, type SourceRights } from "@/lib/discovery/sources";

export type DiscoverySourceView = SourceItem & {
  snapshotId: string;
  channelId: string;
  adapter: string;
  sourceKey: string;
};

export type DiscoveryCalendarView = {
  id: string;
  channelId: string;
  scheduledOn: string;
  title: string;
  claim: string;
  sourceId: string;
};

type SnapshotRow = {
  id: string;
  channelId: string;
  adapter: string;
  sourceKey: string;
  url: string | null;
  title: string;
  text: string;
  fetchedAt: string;
  rights: string;
};

type SlotRow = {
  id: string;
  channelId: string;
  scheduledOn: string;
  title: string;
  claim: string;
  sourceSnapshotId: string;
  sourceSnapshot: { sourceKey: string; channelId: string } | null;
};

async function requireChannel(channelId: string) {
  const channel = await prisma.channelProfile.findUnique({ where: { id: channelId }, select: { id: true } });
  if (!channel) throw new HttpError("Channel not found.", 404);
}

function asRights(value: string): SourceRights {
  return sourceRightsSchema.parse(value);
}

function toRecord(row: SnapshotRow): SnapshotRecord {
  return {
    channelId: row.channelId,
    adapter: row.adapter,
    sourceKey: row.sourceKey,
    url: row.url,
    title: row.title,
    text: row.text,
    fetchedAt: row.fetchedAt,
    rights: asRights(row.rights),
  };
}

function toView(row: SnapshotRow): DiscoverySourceView {
  const record = toRecord(row);
  return {
    snapshotId: row.id,
    channelId: row.channelId,
    adapter: row.adapter,
    sourceKey: row.sourceKey,
    id: row.sourceKey,
    url: record.url,
    title: record.title,
    text: record.text,
    fetchedAt: record.fetchedAt,
    rights: record.rights,
  };
}

function sameSnapshot(row: SnapshotRow, record: SnapshotRecord): boolean {
  return row.adapter === record.adapter
    && row.url === record.url
    && row.title === record.title
    && row.text === record.text
    && row.fetchedAt === record.fetchedAt
    && row.rights === record.rights;
}

function rankViews(rows: DiscoverySourceView[]): DiscoverySourceView[] {
  return [...rows].sort(compareSources);
}

export async function listChannelDiscovery(channelId: string) {
  await requireChannel(channelId);
  const [sourceRows, slotRows] = await Promise.all([
    prisma.sourceSnapshot.findMany({ where: { channelId } }),
    prisma.channelCalendarSlot.findMany({
      where: { channelId },
      include: { sourceSnapshot: { select: { sourceKey: true, channelId: true } } },
    }),
  ]);

  const sources = rankViews(sourcesVisibleToChannel(sourceRows as SnapshotRow[], channelId).map(toView));
  const calendar = sourcesVisibleToChannel(slotRows as SlotRow[], channelId)
    .filter((slot) => slot.sourceSnapshot?.channelId === channelId)
    .map((slot) => ({
      id: slot.id,
      channelId: slot.channelId,
      scheduledOn: slot.scheduledOn,
      title: slot.title,
      claim: slot.claim,
      sourceId: slot.sourceSnapshot?.sourceKey ?? "",
    }))
    .sort((left, right) => {
      if (left.scheduledOn !== right.scheduledOn) {
        return left.scheduledOn < right.scheduledOn ? -1 : 1;
      }
      if (left.title !== right.title) {
        return left.title < right.title ? -1 : 1;
      }
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    });

  return { sources, calendar };
}

export async function readChannelSource(channelId: string, sourceId: string) {
  await requireChannel(channelId);
  const row = await prisma.sourceSnapshot.findFirst({ where: { channelId, sourceKey: sourceId } });
  if (!row || row.channelId !== channelId || row.sourceKey !== sourceId) {
    throw new HttpError("Not found.", 404);
  }
  return toView(row as SnapshotRow);
}

export async function ingestChannelSources(channelId: string, input: PermittedAdapterRequest) {
  await requireChannel(channelId);
  let collected: SourceItem[];
  try {
    if (input.adapter === "history") {
      collected = await historySources(channelId);
    } else if (input.adapter === "rss") {
      collected = await fetchConfiguredRss(input.allowlist);
    } else {
      collected = readPermittedAdapter(input);
    }
  } catch (error) {
    if (error instanceof DiscoveryRejected) {
      throw new HttpError(error.message, error.status);
    }
    throw error;
  }

  const existing = sourcesVisibleToChannel(
    (await prisma.sourceSnapshot.findMany({ where: { channelId } })) as SnapshotRow[],
    channelId,
  );
  const incoming: SnapshotRecord[] = collected.map((item) => ({
    channelId,
    adapter: input.adapter,
    sourceKey: item.id,
    url: item.url,
    title: item.title,
    text: item.text,
    fetchedAt: item.fetchedAt,
    rights: item.rights,
  }));
  const merged = collapseSnapshots([...existing.map(toRecord), ...incoming]).filter((record) => record.channelId === channelId);

  for (const record of merged) {
    const prior = existing.find((row) => row.sourceKey === record.sourceKey);
    if (prior && sameSnapshot(prior, record)) {
      continue;
    }
    await prisma.sourceSnapshot.upsert({
      where: { channelId_sourceKey: { channelId, sourceKey: record.sourceKey } },
      create: {
        channelId,
        adapter: record.adapter,
        sourceKey: record.sourceKey,
        url: record.url,
        title: record.title,
        text: record.text,
        fetchedAt: record.fetchedAt,
        rights: record.rights,
      },
      update: {
        adapter: record.adapter,
        url: record.url,
        title: record.title,
        text: record.text,
        fetchedAt: record.fetchedAt,
        rights: record.rights,
      },
    });
  }

  return listChannelDiscovery(channelId);
}

export async function scheduleChannelSlot(channelId: string, input: {
  scheduledOn: string;
  title: string;
  claim: string;
  sourceId?: string | null;
}) {
  await requireChannel(channelId);
  const discovery = await listChannelDiscovery(channelId);
  const decision = scheduleGroundedSlot({
    channelId,
    scheduledOn: input.scheduledOn,
    title: input.title,
    claim: input.claim,
    sourceId: input.sourceId,
    sources: discovery.sources,
  });
  if (!decision.allowed) {
    if (decision.reason === "rights_denied") {
      throw new HttpError("That source cannot support a factual claim.", 422);
    }
    if (decision.reason === "invalid_date") {
      throw new HttpError("The calendar date is not a UTC day.", 422);
    }
    throw new HttpError("A factual claim needs a usable source.", 422);
  }

  const source = discovery.sources.find((item) => item.id === decision.slot.sourceId && item.channelId === channelId);
  if (!source) {
    throw new HttpError("A factual claim needs a usable source.", 422);
  }

  const created = await prisma.channelCalendarSlot.create({
    data: {
      channelId,
      scheduledOn: decision.slot.scheduledOn,
      title: decision.slot.title,
      claim: decision.slot.claim,
      sourceSnapshotId: source.snapshotId,
    },
  });

  return {
    id: created.id,
    channelId: decision.slot.channelId,
    scheduledOn: decision.slot.scheduledOn,
    title: decision.slot.title,
    claim: decision.slot.claim,
    sourceId: decision.slot.sourceId,
  };
}

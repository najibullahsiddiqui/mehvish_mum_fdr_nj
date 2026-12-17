CREATE TABLE "SourceSnapshot" (
  "id" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "adapter" TEXT NOT NULL,
  "sourceKey" TEXT NOT NULL,
  "url" TEXT,
  "title" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "fetchedAt" TEXT NOT NULL,
  "rights" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SourceSnapshot_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SourceSnapshot_channelId_sourceKey_key" ON "SourceSnapshot"("channelId", "sourceKey");
CREATE INDEX "SourceSnapshot_channelId_idx" ON "SourceSnapshot"("channelId");
ALTER TABLE "SourceSnapshot" ADD CONSTRAINT "SourceSnapshot_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ChannelCalendarSlot" (
  "id" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "scheduledOn" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "claim" TEXT NOT NULL,
  "sourceSnapshotId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChannelCalendarSlot_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ChannelCalendarSlot_channelId_scheduledOn_idx" ON "ChannelCalendarSlot"("channelId", "scheduledOn");
ALTER TABLE "ChannelCalendarSlot" ADD CONSTRAINT "ChannelCalendarSlot_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChannelCalendarSlot" ADD CONSTRAINT "ChannelCalendarSlot_sourceSnapshotId_fkey" FOREIGN KEY ("sourceSnapshotId") REFERENCES "SourceSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

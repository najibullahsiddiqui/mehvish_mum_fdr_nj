CREATE TABLE "ChannelPolicyVersion" (
  "id" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "versionNumber" INTEGER NOT NULL,
  "niche" TEXT NOT NULL,
  "language" TEXT NOT NULL,
  "audience" TEXT NOT NULL,
  "tone" TEXT NOT NULL,
  "videoStyle" TEXT NOT NULL,
  "contentPillars" TEXT[] NOT NULL,
  "ctaStyle" TEXT NOT NULL,
  "doNotSay" TEXT[] NOT NULL,
  "competitorChannels" TEXT[] NOT NULL,
  "monetizationGoal" TEXT NOT NULL,
  "guidelines" TEXT NOT NULL DEFAULT '',
  "examples" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "note" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChannelPolicyVersion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ChannelPolicyVersion_channelId_versionNumber_key" ON "ChannelPolicyVersion"("channelId", "versionNumber");
CREATE INDEX "ChannelPolicyVersion_channelId_idx" ON "ChannelPolicyVersion"("channelId");
ALTER TABLE "ChannelPolicyVersion" ADD CONSTRAINT "ChannelPolicyVersion_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "ChannelPolicyVersion" (
  "id", "channelId", "versionNumber", "niche", "language", "audience", "tone", "videoStyle",
  "contentPillars", "ctaStyle", "doNotSay", "competitorChannels", "monetizationGoal",
  "guidelines", "examples", "note", "createdAt"
)
SELECT
  'policy-' || c."id",
  c."id",
  1,
  c."niche",
  c."language",
  c."audience",
  c."tone",
  c."videoStyle",
  c."contentPillars",
  c."ctaStyle",
  c."doNotSay",
  c."competitorChannels",
  c."monetizationGoal",
  '',
  ARRAY[]::TEXT[],
  'Backfill from the current channel profile',
  c."updatedAt"
FROM "ChannelProfile" c
WHERE NOT EXISTS (
  SELECT 1 FROM "ChannelPolicyVersion" v WHERE v."channelId" = c."id"
);

CREATE TABLE "ChannelMemoryEntry" (
  "id" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChannelMemoryEntry_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ChannelMemoryEntry_channelId_active_idx" ON "ChannelMemoryEntry"("channelId", "active");
ALTER TABLE "ChannelMemoryEntry" ADD CONSTRAINT "ChannelMemoryEntry_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

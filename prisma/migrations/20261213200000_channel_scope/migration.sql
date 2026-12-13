ALTER TABLE "ChannelProfile" ADD COLUMN "slug" TEXT;

UPDATE "ChannelProfile"
SET "slug" = 'channel-' || substr(md5(id), 1, 12)
WHERE "slug" IS NULL;

ALTER TABLE "ChannelProfile" ALTER COLUMN "slug" SET NOT NULL;
CREATE UNIQUE INDEX "ChannelProfile_slug_key" ON "ChannelProfile"("slug");

CREATE TABLE "SocialAccount" (
  "id" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "platform" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "externalAccountId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'disconnected',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SocialAccount_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SocialAccount_channelId_platform_label_key" ON "SocialAccount"("channelId", "platform", "label");
CREATE UNIQUE INDEX "SocialAccount_platform_externalAccountId_key" ON "SocialAccount"("platform", "externalAccountId");
CREATE INDEX "SocialAccount_channelId_idx" ON "SocialAccount"("channelId");
ALTER TABLE "SocialAccount" ADD CONSTRAINT "SocialAccount_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Idea" ADD COLUMN "channelId" TEXT;
UPDATE "Idea" AS idea
SET "channelId" = channel.id
FROM (
  SELECT id FROM "ChannelProfile" ORDER BY "createdAt" ASC LIMIT 1
) AS channel
WHERE idea."channelId" IS NULL;
ALTER TABLE "Idea" ALTER COLUMN "channelId" SET NOT NULL;
CREATE INDEX "Idea_channelId_idx" ON "Idea"("channelId");
ALTER TABLE "Idea" ADD CONSTRAINT "Idea_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "VideoProject" ADD COLUMN "channelId" TEXT;
UPDATE "VideoProject" AS project
SET "channelId" = channel.id
FROM (
  SELECT id FROM "ChannelProfile" ORDER BY "createdAt" ASC LIMIT 1
) AS channel
WHERE project."channelId" IS NULL;
ALTER TABLE "VideoProject" ALTER COLUMN "channelId" SET NOT NULL;
CREATE INDEX "VideoProject_channelId_idx" ON "VideoProject"("channelId");
ALTER TABLE "VideoProject" ADD CONSTRAINT "VideoProject_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

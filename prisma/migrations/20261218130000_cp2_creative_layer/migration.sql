ALTER TABLE "VideoProject" ADD COLUMN IF NOT EXISTS "productionStage" TEXT NOT NULL DEFAULT 'brief';
ALTER TABLE "VideoProject" ADD COLUMN IF NOT EXISTS "productionPlan" JSONB;

ALTER TABLE "ScriptVersion" ADD COLUMN IF NOT EXISTS "beatsJson" JSONB;
ALTER TABLE "ScriptVersion" ADD COLUMN IF NOT EXISTS "critiqueSummary" JSONB;
ALTER TABLE "ScriptVersion" ADD COLUMN IF NOT EXISTS "embedding" DOUBLE PRECISION[] DEFAULT ARRAY[]::DOUBLE PRECISION[];
ALTER TABLE "ScriptVersion" ADD COLUMN IF NOT EXISTS "hookPatternId" TEXT;
ALTER TABLE "ScriptVersion" ADD COLUMN IF NOT EXISTS "templateId" TEXT;

ALTER TABLE "GenerationLog" ADD COLUMN IF NOT EXISTS "role" TEXT;
ALTER TABLE "GenerationLog" ADD COLUMN IF NOT EXISTS "promptHash" TEXT;

CREATE TABLE IF NOT EXISTS "ContentBrief" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "objective" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "durationSec" INTEGER NOT NULL,
    "language" TEXT NOT NULL,
    "evidencePack" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ContentBrief_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ContentBrief_projectId_idx" ON "ContentBrief"("projectId");
ALTER TABLE "ContentBrief" ADD CONSTRAINT "ContentBrief_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "VideoProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "ScriptDraft" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "round" INTEGER NOT NULL DEFAULT 1,
    "providerRole" TEXT NOT NULL,
    "beatsJson" JSONB NOT NULL,
    "scriptJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ScriptDraft_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ScriptDraft_projectId_round_idx" ON "ScriptDraft"("projectId", "round");
ALTER TABLE "ScriptDraft" ADD CONSTRAINT "ScriptDraft_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "VideoProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "ScriptCritique" (
    "id" TEXT NOT NULL,
    "scriptDraftId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "rubric" JSONB NOT NULL,
    "weakestLine" TEXT,
    "passed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ScriptCritique_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ScriptCritique_scriptDraftId_idx" ON "ScriptCritique"("scriptDraftId");
ALTER TABLE "ScriptCritique" ADD CONSTRAINT "ScriptCritique_scriptDraftId_fkey" FOREIGN KEY ("scriptDraftId") REFERENCES "ScriptDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "EditDecisionList" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "templateId" TEXT NOT NULL,
    "timeline" JSONB NOT NULL,
    "validatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EditDecisionList_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "EditDecisionList_projectId_revisionId_version_key" ON "EditDecisionList"("projectId", "revisionId", "version");
CREATE INDEX IF NOT EXISTS "EditDecisionList_projectId_idx" ON "EditDecisionList"("projectId");
ALTER TABLE "EditDecisionList" ADD CONSTRAINT "EditDecisionList_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "VideoProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "AssetLicense" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "licenseName" TEXT NOT NULL,
    "url" TEXT,
    "attribution" TEXT,
    "retrievedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AssetLicense_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AssetLicense_source_idx" ON "AssetLicense"("source");

CREATE TABLE IF NOT EXISTS "PerformanceImport" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "fileHash" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "rawColumns" JSONB NOT NULL,
    "rowCount" INTEGER NOT NULL DEFAULT 0,
    "boundary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PerformanceImport_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PerformanceImport_channelId_fileHash_key" ON "PerformanceImport"("channelId", "fileHash");
CREATE INDEX IF NOT EXISTS "PerformanceImport_channelId_idx" ON "PerformanceImport"("channelId");
ALTER TABLE "PerformanceImport" ADD CONSTRAINT "PerformanceImport_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "TrendSignal" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "window" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL,
    "termsNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TrendSignal_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "TrendSignal_channelId_fetchedAt_idx" ON "TrendSignal"("channelId", "fetchedAt");
ALTER TABLE "TrendSignal" ADD CONSTRAINT "TrendSignal_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "Opportunity" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "coveragePercent" DOUBLE PRECISION NOT NULL,
    "score" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'hypothesis',
    "evidenceIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "dimensions" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Opportunity_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "Opportunity_channelId_status_idx" ON "Opportunity"("channelId", "status");
ALTER TABLE "Opportunity" ADD CONSTRAINT "Opportunity_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "TopicLedgerEntry" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "hookPattern" TEXT,
    "templateId" TEXT,
    "projectId" TEXT,
    "embedding" DOUBLE PRECISION[] DEFAULT ARRAY[]::DOUBLE PRECISION[],
    "blockedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TopicLedgerEntry_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "TopicLedgerEntry_channelId_createdAt_idx" ON "TopicLedgerEntry"("channelId", "createdAt");
ALTER TABLE "TopicLedgerEntry" ADD CONSTRAINT "TopicLedgerEntry_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "KnowledgeItem" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "lesson" TEXT NOT NULL,
    "evidenceIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'proposed',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "KnowledgeItem_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "KnowledgeItem_channelId_status_idx" ON "KnowledgeItem"("channelId", "status");
ALTER TABLE "KnowledgeItem" ADD CONSTRAINT "KnowledgeItem_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "HookPattern" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "pattern" TEXT NOT NULL,
    "example" TEXT NOT NULL,
    "pillar" TEXT,
    "outcome" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HookPattern_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "HookPattern_channelId_pillar_idx" ON "HookPattern"("channelId", "pillar");
ALTER TABLE "HookPattern" ADD CONSTRAINT "HookPattern_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "ContentExperiment" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "variable" TEXT NOT NULL,
    "hypothesis" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "assignments" JSONB,
    "result" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ContentExperiment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ContentExperiment_channelId_status_idx" ON "ContentExperiment"("channelId", "status");
ALTER TABLE "ContentExperiment" ADD CONSTRAINT "ContentExperiment_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
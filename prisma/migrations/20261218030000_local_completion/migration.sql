-- Additive local-completion tables. Existing rows stay in place.

ALTER TABLE "WorkflowRun" ADD COLUMN IF NOT EXISTS "projectId" TEXT;
ALTER TABLE "WorkflowRun" ADD COLUMN IF NOT EXISTS "mode" TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE "WorkflowRun" ADD COLUMN IF NOT EXISTS "currentStep" TEXT;
ALTER TABLE "WorkflowRun" ADD COLUMN IF NOT EXISTS "cancelRequested" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "WorkflowRun" ADD COLUMN IF NOT EXISTS "failureReason" TEXT;

CREATE INDEX IF NOT EXISTS "WorkflowRun_projectId_idx" ON "WorkflowRun"("projectId");

CREATE TABLE IF NOT EXISTS "WorkflowStep" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempt" INTEGER NOT NULL DEFAULT 0,
    "checkpoint" JSONB,
    "error" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WorkflowStep_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "WorkflowStep_runId_name_key" ON "WorkflowStep"("runId", "name");
CREATE INDEX IF NOT EXISTS "WorkflowStep_runId_position_idx" ON "WorkflowStep"("runId", "position");

ALTER TABLE "WorkflowStep" DROP CONSTRAINT IF EXISTS "WorkflowStep_runId_fkey";
ALTER TABLE "WorkflowStep" ADD CONSTRAINT "WorkflowStep_runId_fkey" FOREIGN KEY ("runId") REFERENCES "WorkflowRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "ProjectRender" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "outputPath" TEXT NOT NULL,
    "thumbnailPath" TEXT,
    "captionsPath" TEXT,
    "manifestPath" TEXT,
    "checksum" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "voiceSource" TEXT NOT NULL DEFAULT 'local-tone',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProjectRender_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ProjectRender_projectId_createdAt_idx" ON "ProjectRender"("projectId", "createdAt");
ALTER TABLE "ProjectRender" DROP CONSTRAINT IF EXISTS "ProjectRender_projectId_fkey";
ALTER TABLE "ProjectRender" ADD CONSTRAINT "ProjectRender_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "VideoProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "QualityReportRecord" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "renderId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "report" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "QualityReportRecord_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "QualityReportRecord_projectId_createdAt_idx" ON "QualityReportRecord"("projectId", "createdAt");
ALTER TABLE "QualityReportRecord" DROP CONSTRAINT IF EXISTS "QualityReportRecord_projectId_fkey";
ALTER TABLE "QualityReportRecord" ADD CONSTRAINT "QualityReportRecord_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "VideoProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "ProjectApproval" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "qualityReportId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProjectApproval_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ProjectApproval_projectId_revisionId_checksum_key" ON "ProjectApproval"("projectId", "revisionId", "checksum");
CREATE INDEX IF NOT EXISTS "ProjectApproval_projectId_idx" ON "ProjectApproval"("projectId");
ALTER TABLE "ProjectApproval" DROP CONSTRAINT IF EXISTS "ProjectApproval_projectId_fkey";
ALTER TABLE "ProjectApproval" ADD CONSTRAINT "ProjectApproval_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "VideoProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "ExportHandoff" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "placement" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'exported',
    "packageDir" TEXT NOT NULL,
    "zipPath" TEXT,
    "publishedUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ExportHandoff_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ExportHandoff_projectId_revisionId_placement_key" ON "ExportHandoff"("projectId", "revisionId", "placement");
CREATE INDEX IF NOT EXISTS "ExportHandoff_channelId_createdAt_idx" ON "ExportHandoff"("channelId", "createdAt");
ALTER TABLE "ExportHandoff" DROP CONSTRAINT IF EXISTS "ExportHandoff_channelId_fkey";
ALTER TABLE "ExportHandoff" ADD CONSTRAINT "ExportHandoff_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExportHandoff" DROP CONSTRAINT IF EXISTS "ExportHandoff_projectId_fkey";
ALTER TABLE "ExportHandoff" ADD CONSTRAINT "ExportHandoff_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "VideoProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "AnalyticsSnapshotRecord" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "snapshotKey" TEXT NOT NULL,
    "fetchedAt" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "windowStart" TEXT NOT NULL,
    "windowEnd" TEXT NOT NULL,
    "metrics" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AnalyticsSnapshotRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AnalyticsSnapshotRecord_channelId_snapshotKey_key" ON "AnalyticsSnapshotRecord"("channelId", "snapshotKey");
CREATE INDEX IF NOT EXISTS "AnalyticsSnapshotRecord_channelId_idx" ON "AnalyticsSnapshotRecord"("channelId");
ALTER TABLE "AnalyticsSnapshotRecord" DROP CONSTRAINT IF EXISTS "AnalyticsSnapshotRecord_channelId_fkey";
ALTER TABLE "AnalyticsSnapshotRecord" ADD CONSTRAINT "AnalyticsSnapshotRecord_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "AnalyticsLearningState" (
    "channelId" TEXT NOT NULL,
    "policyVersion" INTEGER NOT NULL DEFAULT 0,
    "approvedProposalId" TEXT,
    "approvalActor" TEXT,
    "approvalProposalId" TEXT,
    "appliedProposalIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AnalyticsLearningState_pkey" PRIMARY KEY ("channelId")
);

ALTER TABLE "AnalyticsLearningState" DROP CONSTRAINT IF EXISTS "AnalyticsLearningState_channelId_fkey";
ALTER TABLE "AnalyticsLearningState" ADD CONSTRAINT "AnalyticsLearningState_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

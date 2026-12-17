CREATE TABLE "WorkflowRun" (
  "id" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'QUEUED',
  "leaseOwner" TEXT,
  "leaseUntil" TIMESTAMP(3),
  "fence" INTEGER NOT NULL DEFAULT 0,
  "outcome" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WorkflowRun_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WorkflowRun_channelId_status_idx" ON "WorkflowRun"("channelId", "status");
ALTER TABLE "WorkflowRun" ADD CONSTRAINT "WorkflowRun_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ChannelBudget" (
  "channelId" TEXT NOT NULL,
  "capMinor" INTEGER NOT NULL DEFAULT 0,
  "reservedMinor" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChannelBudget_pkey" PRIMARY KEY ("channelId")
);

ALTER TABLE "ChannelBudget" ADD CONSTRAINT "ChannelBudget_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

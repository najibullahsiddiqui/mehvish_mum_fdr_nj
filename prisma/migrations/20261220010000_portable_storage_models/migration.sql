ALTER TABLE "ChannelProfile" ADD COLUMN IF NOT EXISTS "defaultQualityProfile" TEXT NOT NULL DEFAULT 'lightweight_local';

CREATE TABLE IF NOT EXISTS "AiModelRecord" (
    "id" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "family" TEXT NOT NULL,
    "revision" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "downloadGb" DOUBLE PRECISION NOT NULL,
    "installedGb" DOUBLE PRECISION,
    "fileLocation" TEXT,
    "quantization" TEXT NOT NULL,
    "estimatedRamGb" DOUBLE PRECISION NOT NULL,
    "estimatedVramGb" DOUBLE PRECISION NOT NULL,
    "supportedHardware" TEXT[],
    "languages" TEXT[],
    "license" TEXT NOT NULL,
    "commercialUse" TEXT NOT NULL,
    "installationStatus" TEXT NOT NULL DEFAULT 'catalogued',
    "availability" TEXT NOT NULL DEFAULT 'unavailable',
    "healthStatus" TEXT NOT NULL DEFAULT 'unknown',
    "benchmarkStatus" TEXT NOT NULL DEFAULT 'unverified',
    "checksum" TEXT,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AiModelRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AiModelRecord_modelId_key" ON "AiModelRecord"("modelId");

-- E1: secuencias de seguimiento. Solo tablas nuevas; no toca ninguna existente.

CREATE TYPE "SequenceEnrollmentStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'STOPPED', 'FAILED');
CREATE TYPE "SequenceStopReason" AS ENUM ('REPLIED', 'MANUAL', 'OPTED_OUT', 'BLOCKED');
CREATE TYPE "SequenceEnrollSource" AS ENUM ('MANUAL', 'TAG', 'FLOW');

CREATE TABLE "Sequence" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "tagId" TEXT,
    "channelId" TEXT,
    "activatedAt" TIMESTAMP(3),
    "tagScanAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Sequence_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SequenceStep" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "sequenceId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "waitDays" INTEGER NOT NULL DEFAULT 0,
    "text" TEXT NOT NULL,
    "templateName" TEXT NOT NULL,
    "templateLanguage" TEXT,
    CONSTRAINT "SequenceStep_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SequenceEnrollment" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "sequenceId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "status" "SequenceEnrollmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "source" "SequenceEnrollSource" NOT NULL,
    "stepIndex" INTEGER NOT NULL DEFAULT 0,
    "nextRunAt" TIMESTAMP(3) NOT NULL,
    "stopReason" "SequenceStopReason",
    "lastError" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSentAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    CONSTRAINT "SequenceEnrollment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Sequence_accountId_isActive_idx" ON "Sequence"("accountId", "isActive");
CREATE UNIQUE INDEX "SequenceStep_sequenceId_position_key" ON "SequenceStep"("sequenceId", "position");
CREATE INDEX "SequenceEnrollment_status_nextRunAt_idx" ON "SequenceEnrollment"("status", "nextRunAt");
CREATE INDEX "SequenceEnrollment_accountId_personId_idx" ON "SequenceEnrollment"("accountId", "personId");
CREATE INDEX "SequenceEnrollment_sequenceId_status_idx" ON "SequenceEnrollment"("sequenceId", "status");
-- Una persona no puede estar dos veces activa en la misma secuencia (aunque dos inscripciones lleguen a la vez).
CREATE UNIQUE INDEX "SequenceEnrollment_active_unique" ON "SequenceEnrollment"("sequenceId", "personId") WHERE "status" = 'ACTIVE';

ALTER TABLE "SequenceStep" ADD CONSTRAINT "SequenceStep_sequenceId_fkey" FOREIGN KEY ("sequenceId") REFERENCES "Sequence"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SequenceEnrollment" ADD CONSTRAINT "SequenceEnrollment_sequenceId_fkey" FOREIGN KEY ("sequenceId") REFERENCES "Sequence"("id") ON DELETE CASCADE ON UPDATE CASCADE;

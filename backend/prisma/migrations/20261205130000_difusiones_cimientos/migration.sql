-- CreateEnum
CREATE TYPE "BroadcastStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'SENDING', 'PAUSED', 'FINISHED', 'CANCELED');

-- CreateEnum
CREATE TYPE "BroadcastPauseReason" AS ENUM ('MANUAL', 'FAILURES', 'TEMPLATE', 'CHANNEL');

-- CreateEnum
CREATE TYPE "BroadcastRecipientStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'FAILED', 'UNCONFIRMED', 'SKIPPED', 'CANCELED');

-- CreateEnum
CREATE TYPE "BroadcastBatchVerdict" AS ENUM ('WAIT', 'OK', 'PAUSE');

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "canSendBroadcasts" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "errorCode" INTEGER;

-- CreateTable
CREATE TABLE "Broadcast" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "templateName" TEXT NOT NULL,
    "templateLanguage" TEXT NOT NULL,
    "variables" JSONB NOT NULL DEFAULT '[]',
    "media" JSONB,
    "audience" JSONB NOT NULL,
    "status" "BroadcastStatus" NOT NULL DEFAULT 'DRAFT',
    "pauseReason" "BroadcastPauseReason",
    "scheduledAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "category" "TemplateCategory",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Broadcast_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BroadcastRecipient" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "broadcastId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "conversationId" TEXT,
    "status" "BroadcastRecipientStatus" NOT NULL DEFAULT 'PENDING',
    "batchId" TEXT,
    "messageId" TEXT,
    "metaCode" INTEGER,
    "reason" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "retryAfter" TIMESTAMP(3),
    "claimedAt" TIMESTAMP(3),
    "sendStartedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "repliedAt" TIMESTAMP(3),
    "optedOutAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BroadcastRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BroadcastBatch" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "broadcastId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "size" INTEGER NOT NULL,
    "sentAt" TIMESTAMP(3),
    "verdict" "BroadcastBatchVerdict",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BroadcastBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedAudience" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "filters" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedAudience_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactImport" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "accepted" INTEGER NOT NULL DEFAULT 0,
    "rejected" INTEGER NOT NULL DEFAULT 0,
    "tagId" TEXT,
    "uploadedById" TEXT NOT NULL,
    "consentById" TEXT NOT NULL,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BroadcastTestSend" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "broadcastId" TEXT NOT NULL,
    "sentById" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BroadcastTestSend_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BroadcastSettings" (
    "accountId" TEXT NOT NULL,
    "restDays" INTEGER NOT NULL DEFAULT 7,
    "excludeAttended" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BroadcastSettings_pkey" PRIMARY KEY ("accountId")
);

-- CreateTable
CREATE TABLE "WhatsappRate" (
    "id" TEXT NOT NULL,
    "countryCode" TEXT NOT NULL,
    "category" "TemplateCategory" NOT NULL,
    "price" DECIMAL(10,6) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "effectiveFrom" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsappRate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Holiday" (
    "id" TEXT NOT NULL,
    "countryCode" TEXT NOT NULL DEFAULT 'CO',
    "date" DATE NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "Holiday_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Broadcast_accountId_status_idx" ON "Broadcast"("accountId", "status");

-- CreateIndex
CREATE INDEX "Broadcast_status_scheduledAt_idx" ON "Broadcast"("status", "scheduledAt");

-- CreateIndex
CREATE INDEX "BroadcastRecipient_broadcastId_status_idx" ON "BroadcastRecipient"("broadcastId", "status");

-- CreateIndex
CREATE INDEX "BroadcastRecipient_accountId_claimedAt_idx" ON "BroadcastRecipient"("accountId", "claimedAt");

-- CreateIndex
CREATE INDEX "BroadcastRecipient_accountId_personId_sentAt_idx" ON "BroadcastRecipient"("accountId", "personId", "sentAt");

-- CreateIndex
CREATE INDEX "BroadcastRecipient_messageId_idx" ON "BroadcastRecipient"("messageId");

-- CreateIndex
CREATE INDEX "BroadcastRecipient_batchId_idx" ON "BroadcastRecipient"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "BroadcastRecipient_broadcastId_personId_key" ON "BroadcastRecipient"("broadcastId", "personId");

-- CreateIndex
CREATE INDEX "BroadcastBatch_accountId_idx" ON "BroadcastBatch"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "BroadcastBatch_broadcastId_number_key" ON "BroadcastBatch"("broadcastId", "number");

-- CreateIndex
CREATE INDEX "SavedAudience_accountId_idx" ON "SavedAudience"("accountId");

-- CreateIndex
CREATE INDEX "ContactImport_accountId_createdAt_idx" ON "ContactImport"("accountId", "createdAt");

-- CreateIndex
CREATE INDEX "BroadcastTestSend_accountId_createdAt_idx" ON "BroadcastTestSend"("accountId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsappRate_countryCode_category_effectiveFrom_key" ON "WhatsappRate"("countryCode", "category", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "Holiday_countryCode_date_key" ON "Holiday"("countryCode", "date");

-- AddForeignKey
ALTER TABLE "Broadcast" ADD CONSTRAINT "Broadcast_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BroadcastRecipient" ADD CONSTRAINT "BroadcastRecipient_broadcastId_fkey" FOREIGN KEY ("broadcastId") REFERENCES "Broadcast"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BroadcastRecipient" ADD CONSTRAINT "BroadcastRecipient_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "BroadcastBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BroadcastBatch" ADD CONSTRAINT "BroadcastBatch_broadcastId_fkey" FOREIGN KEY ("broadcastId") REFERENCES "Broadcast"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedAudience" ADD CONSTRAINT "SavedAudience_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactImport" ADD CONSTRAINT "ContactImport_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BroadcastTestSend" ADD CONSTRAINT "BroadcastTestSend_broadcastId_fkey" FOREIGN KEY ("broadcastId") REFERENCES "Broadcast"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BroadcastSettings" ADD CONSTRAINT "BroadcastSettings_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

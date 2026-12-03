-- CreateEnum
CREATE TYPE "ReminderKind" AS ENUM ('FLOW', 'TEMPLATE');

-- CreateEnum
CREATE TYPE "ReminderStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'FAILED', 'CANCELED');

-- CreateTable
CREATE TABLE "ScheduledReminder" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "runAt" TIMESTAMP(3) NOT NULL,
    "kind" "ReminderKind" NOT NULL,
    "automationId" TEXT,
    "templateName" TEXT,
    "templateLanguage" TEXT,
    "label" TEXT NOT NULL,
    "status" "ReminderStatus" NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "claimedAt" TIMESTAMP(3),
    "executedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScheduledReminder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ScheduledReminder_status_runAt_idx" ON "ScheduledReminder"("status", "runAt");

-- CreateIndex
CREATE INDEX "ScheduledReminder_conversationId_status_idx" ON "ScheduledReminder"("conversationId", "status");

-- AddForeignKey
ALTER TABLE "ScheduledReminder" ADD CONSTRAINT "ScheduledReminder_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

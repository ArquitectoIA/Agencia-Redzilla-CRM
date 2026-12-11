-- CreateEnum
CREATE TYPE "AiSuggestionSource" AS ENUM ('BUTTON', 'TRAINING');

-- CreateEnum
CREATE TYPE "AiSuggestionStatus" AS ENUM ('PENDING', 'SENT_AS_IS', 'EDITED', 'UNUSED', 'SUPERSEDED');

-- AlterTable
ALTER TABLE "AiAgentConfig" ADD COLUMN     "trainingMode" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "AiSuggestion" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "source" "AiSuggestionSource" NOT NULL,
    "status" "AiSuggestionStatus" NOT NULL DEFAULT 'PENDING',
    "text" TEXT NOT NULL,
    "finalText" TEXT,
    "similarity" DOUBLE PRECISION,
    "model" TEXT NOT NULL,
    "messageId" TEXT,
    "createdById" TEXT,
    "resolvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "AiSuggestion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiSuggestion_accountId_status_resolvedAt_idx" ON "AiSuggestion"("accountId", "status", "resolvedAt");

-- CreateIndex
CREATE INDEX "AiSuggestion_accountId_conversationId_createdAt_idx" ON "AiSuggestion"("accountId", "conversationId", "createdAt");

-- AddForeignKey
ALTER TABLE "AiSuggestion" ADD CONSTRAINT "AiSuggestion_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiSuggestion" ADD CONSTRAINT "AiSuggestion_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Una sola propuesta pendiente por conversación (Prisma no expresa índices parciales).
CREATE UNIQUE INDEX "AiSuggestion_un_pendiente_idx" ON "AiSuggestion" ("conversationId") WHERE "status" = 'PENDING';

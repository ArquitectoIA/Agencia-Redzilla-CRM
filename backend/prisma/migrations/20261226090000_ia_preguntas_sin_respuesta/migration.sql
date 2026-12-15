-- D4 · Preguntas sin respuesta: lo que la IA no supo responder se guarda para que una persona lo conteste.
ALTER TYPE "AiLessonOrigin" ADD VALUE 'QUESTION';

CREATE TYPE "AiQuestionStatus" AS ENUM ('PENDING', 'ANSWERED', 'DISCARDED');

CREATE TABLE "AiUnansweredQuestion" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "status" "AiQuestionStatus" NOT NULL DEFAULT 'PENDING',
    "answer" TEXT,
    "lessonId" TEXT,
    "answeredById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "AiUnansweredQuestion_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AiUnansweredQuestion_accountId_status_createdAt_idx" ON "AiUnansweredQuestion"("accountId", "status", "createdAt");
CREATE INDEX "AiUnansweredQuestion_accountId_conversationId_status_idx" ON "AiUnansweredQuestion"("accountId", "conversationId", "status");

ALTER TABLE "AiUnansweredQuestion" ADD CONSTRAINT "AiUnansweredQuestion_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

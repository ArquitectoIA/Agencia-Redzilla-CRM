-- La IA aprende de verdad: lecciones que una persona aprueba y la IA de atención usa, y la frase de «Corregir».
-- Aditiva: no toca ninguna fila existente.

ALTER TYPE "AiTask" ADD VALUE IF NOT EXISTS 'LESSONS';

CREATE TYPE "AiLessonStatus" AS ENUM ('PENDING', 'ACTIVE', 'DISABLED', 'DISCARDED');
CREATE TYPE "AiLessonOrigin" AS ENUM ('AUTO', 'CORRECTION');

ALTER TABLE "AiSuggestion" ADD COLUMN "correction" TEXT;

CREATE TABLE "AiLesson" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "textKey" TEXT NOT NULL,
    "status" "AiLessonStatus" NOT NULL DEFAULT 'PENDING',
    "origin" "AiLessonOrigin" NOT NULL,
    "sourceSuggestionIds" TEXT[],
    "createdById" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "activatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiLesson_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AiLesson_accountId_textKey_key" ON "AiLesson"("accountId", "textKey");
CREATE INDEX "AiLesson_accountId_status_activatedAt_idx" ON "AiLesson"("accountId", "status", "activatedAt");

ALTER TABLE "AiLesson" ADD CONSTRAINT "AiLesson_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

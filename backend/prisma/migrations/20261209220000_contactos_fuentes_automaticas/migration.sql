-- Importación automática: una hoja de Google Sheets o un enlace que se vuelve a leer cada cierto tiempo.
CREATE TABLE "ContactImportSource" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "mapping" JSONB NOT NULL,
    "tagId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "everyMinutes" INTEGER NOT NULL DEFAULT 60,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "nextRunAt" TIMESTAMP(3) NOT NULL,
    "lastRunAt" TIMESTAMP(3),
    "lastStatus" TEXT,
    "lastError" TEXT,
    "lastSummary" JSONB,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactImportSource_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ContactImportSource_accountId_idx" ON "ContactImportSource"("accountId");
CREATE INDEX "ContactImportSource_enabled_nextRunAt_idx" ON "ContactImportSource"("enabled", "nextRunAt");

ALTER TABLE "ContactImportSource" ADD CONSTRAINT "ContactImportSource_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

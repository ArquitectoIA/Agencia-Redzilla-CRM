-- Plantillas de Meta: de qué cuenta de WhatsApp viene cada una y cómo está armada. Las existentes quedan como locales.
ALTER TYPE "TemplateStatus" ADD VALUE 'PAUSED';
ALTER TYPE "TemplateStatus" ADD VALUE 'DISABLED';
ALTER TYPE "TemplateStatus" ADD VALUE 'OTHER';

ALTER TABLE "MessageTemplate" ADD COLUMN "wabaId" TEXT NOT NULL DEFAULT '';
ALTER TABLE "MessageTemplate" ADD COLUMN "components" JSONB;
ALTER TABLE "MessageTemplate" ADD COLUMN "parameterFormat" TEXT NOT NULL DEFAULT 'POSITIONAL';

DROP INDEX "MessageTemplate_accountId_name_language_key";
CREATE UNIQUE INDEX "MessageTemplate_accountId_wabaId_name_language_key" ON "MessageTemplate"("accountId", "wabaId", "name", "language");

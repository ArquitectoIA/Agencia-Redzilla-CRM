-- AlterTable
ALTER TABLE "Membership" ADD COLUMN "canManageTemplates" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "MessageTemplate" ADD COLUMN "metaId" TEXT,
ADD COLUMN "rejectedReason" TEXT;

-- CreateTable
CREATE TABLE "TemplateMedia" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "kind" "AttachmentKind" NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "providerIds" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TemplateMedia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TemplateMedia_templateId_key" ON "TemplateMedia"("templateId");

-- CreateIndex
CREATE INDEX "TemplateMedia_accountId_idx" ON "TemplateMedia"("accountId");

-- AddForeignKey
ALTER TABLE "TemplateMedia" ADD CONSTRAINT "TemplateMedia_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "MessageTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

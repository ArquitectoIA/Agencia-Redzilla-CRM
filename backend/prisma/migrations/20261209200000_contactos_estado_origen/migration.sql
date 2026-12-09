-- CreateEnum
CREATE TYPE "PersonStatus" AS ENUM ('NEW', 'INTERESTED', 'CUSTOMER', 'LOST');

-- CreateEnum
CREATE TYPE "PersonSource" AS ENUM ('WHATSAPP', 'WEBCHAT', 'INSTAGRAM', 'MESSENGER', 'TELEGRAM', 'TIKTOK', 'META_AD', 'IMPORT', 'MANUAL', 'API');

-- AlterTable
ALTER TABLE "Person" ADD COLUMN "status" "PersonStatus" NOT NULL DEFAULT 'NEW',
ADD COLUMN "source" "PersonSource";

-- CreateIndex
CREATE INDEX "Person_accountId_status_idx" ON "Person"("accountId", "status");

-- CreateIndex
CREATE INDEX "Person_accountId_source_idx" ON "Person"("accountId", "source");

-- Relleno de lo que ya existe. Origen: el de la primera conversación (anuncio de Meta si traía los datos del anuncio, si no el canal).
UPDATE "Person" p
SET "source" = CASE
    WHEN first_conv."referral" IS NOT NULL AND first_conv."referral"::text <> 'null' THEN 'META_AD'::"PersonSource"
    ELSE first_conv."type"::text::"PersonSource"
  END
FROM (
  SELECT DISTINCT ON (conv."personId") conv."personId", conv."referral", ch."type"
  FROM "Conversation" conv
  JOIN "ChannelConnection" ch ON ch."id" = conv."channelId"
  ORDER BY conv."personId", conv."createdAt" ASC
) first_conv
WHERE first_conv."personId" = p."id";

-- Quien entró por una carga de archivo y no tiene chat.
UPDATE "Person"
SET "source" = 'IMPORT'
WHERE "source" IS NULL
  AND "id" IN (SELECT "personId" FROM "ContactImportRow" WHERE "personId" IS NOT NULL);

-- Estado: quien ya tiene una oportunidad ganada es cliente; el resto empieza en «Nuevo».
UPDATE "Person"
SET "status" = 'CUSTOMER'
WHERE "id" IN (
  SELECT o."personId" FROM "Opportunity" o JOIN "Stage" s ON s."id" = o."stageId" WHERE s."kind" = 'WON'
);

-- Difusiones, versión 2 (plan difusiones, T02): quita lo que la versión 2 no usa y añade lo que necesita.
-- Borra tablas y columnas de la versión 1. Solo existían en desarrollo y nunca tuvieron datos de clientes.

-- Guarda (R28): si alguna tabla de difusiones tiene filas de uso real, la migración se niega a correr.
-- Las tablas de siembra (tarifas, festivos, ajustes) se borran sin condición: los ajustes de descanso
-- dejan de existir en la versión 2, así que también se pierden los que una cuenta haya cambiado.
-- Todo el archivo corre en una sola transacción (sin BEGIN/COMMIT internos): si algo falla, no queda nada a medias.
DO $$
DECLARE
  used TEXT;
BEGIN
  SELECT string_agg(t, ', ') INTO used FROM (
    SELECT 'Broadcast' AS t WHERE EXISTS (SELECT 1 FROM "Broadcast")
    UNION ALL SELECT 'BroadcastRecipient' WHERE EXISTS (SELECT 1 FROM "BroadcastRecipient")
    UNION ALL SELECT 'BroadcastBatch' WHERE EXISTS (SELECT 1 FROM "BroadcastBatch")
    UNION ALL SELECT 'BroadcastTestSend' WHERE EXISTS (SELECT 1 FROM "BroadcastTestSend")
    UNION ALL SELECT 'SavedAudience' WHERE EXISTS (SELECT 1 FROM "SavedAudience")
    UNION ALL SELECT 'ContactImport' WHERE EXISTS (SELECT 1 FROM "ContactImport")
  ) AS con_filas;
  IF used IS NOT NULL THEN
    RAISE EXCEPTION 'Difusiones v2: hay filas en % y esta migración las borraría. Revísalas antes de seguir.', used;
  END IF;
END $$;

-- CreateEnum
CREATE TYPE "BroadcastCancelReason" AS ENUM ('MANUAL', 'TEMPLATE', 'CHANNEL', 'PERMISSION');

-- AlterEnum
CREATE TYPE "BroadcastRecipientStatus_new" AS ENUM ('PENDING', 'SENDING', 'SENT', 'FAILED', 'CANCELED');
ALTER TABLE "public"."BroadcastRecipient" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "BroadcastRecipient" ALTER COLUMN "status" TYPE "BroadcastRecipientStatus_new" USING ("status"::text::"BroadcastRecipientStatus_new");
ALTER TYPE "BroadcastRecipientStatus" RENAME TO "BroadcastRecipientStatus_old";
ALTER TYPE "BroadcastRecipientStatus_new" RENAME TO "BroadcastRecipientStatus";
DROP TYPE "public"."BroadcastRecipientStatus_old";
ALTER TABLE "BroadcastRecipient" ALTER COLUMN "status" SET DEFAULT 'PENDING';

-- AlterEnum
CREATE TYPE "BroadcastStatus_new" AS ENUM ('DRAFT', 'SCHEDULED', 'SENDING', 'FINISHED', 'CANCELED');
ALTER TABLE "public"."Broadcast" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Broadcast" ALTER COLUMN "status" TYPE "BroadcastStatus_new" USING ("status"::text::"BroadcastStatus_new");
ALTER TYPE "BroadcastStatus" RENAME TO "BroadcastStatus_old";
ALTER TYPE "BroadcastStatus_new" RENAME TO "BroadcastStatus";
DROP TYPE "public"."BroadcastStatus_old";
ALTER TABLE "Broadcast" ALTER COLUMN "status" SET DEFAULT 'DRAFT';

-- DropForeignKey
ALTER TABLE "BroadcastBatch" DROP CONSTRAINT "BroadcastBatch_broadcastId_fkey";

-- DropForeignKey
ALTER TABLE "BroadcastRecipient" DROP CONSTRAINT "BroadcastRecipient_batchId_fkey";

-- DropForeignKey
ALTER TABLE "BroadcastSettings" DROP CONSTRAINT "BroadcastSettings_accountId_fkey";

-- DropForeignKey
ALTER TABLE "BroadcastTestSend" DROP CONSTRAINT "BroadcastTestSend_broadcastId_fkey";

-- DropForeignKey
ALTER TABLE "SavedAudience" DROP CONSTRAINT "SavedAudience_accountId_fkey";

-- DropIndex
DROP INDEX "Broadcast_accountId_status_idx";

-- DropIndex
DROP INDEX "BroadcastRecipient_accountId_claimedAt_idx";

-- DropIndex
DROP INDEX "BroadcastRecipient_batchId_idx";

-- AlterTable
ALTER TABLE "Broadcast" DROP COLUMN "category",
DROP COLUMN "pauseReason",
ADD COLUMN     "cancelReason" "BroadcastCancelReason",
ADD COLUMN     "consentAt" TIMESTAMP(3),
ADD COLUMN     "consentById" TEXT,
ADD COLUMN     "deliveredCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "failedCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "pendingCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "readCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "recipientsCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "repliedCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sentCount" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "variables" SET DEFAULT '{}';

-- AlterTable
ALTER TABLE "BroadcastRecipient" DROP COLUMN "attempts",
DROP COLUMN "batchId",
DROP COLUMN "optedOutAt",
DROP COLUMN "retryAfter",
DROP COLUMN "sendStartedAt",
ADD COLUMN     "claimToken" TEXT,
ADD COLUMN     "failedAt" TIMESTAMP(3),
ADD COLUMN     "values" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "ContactImport" DROP COLUMN "consentAt",
DROP COLUMN "consentById",
ADD COLUMN     "columns" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "confirmedAt" TIMESTAMP(3),
ADD COLUMN     "nameColumn" TEXT,
ADD COLUMN     "phoneColumn" TEXT;

-- DropTable
DROP TABLE "BroadcastBatch";

-- DropTable
DROP TABLE "BroadcastSettings";

-- DropTable
DROP TABLE "BroadcastTestSend";

-- DropTable
DROP TABLE "Holiday";

-- DropTable
DROP TABLE "SavedAudience";

-- DropTable
DROP TABLE "WhatsappRate";

-- DropEnum
DROP TYPE "BroadcastBatchVerdict";

-- DropEnum
DROP TYPE "BroadcastPauseReason";

-- CreateTable
CREATE TABLE "ContactImportRow" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "personId" TEXT,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactImportRow_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContactImportRow_importId_personId_idx" ON "ContactImportRow"("importId", "personId");

-- CreateIndex
CREATE INDEX "ContactImportRow_accountId_idx" ON "ContactImportRow"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "ContactImportRow_importId_rowNumber_key" ON "ContactImportRow"("importId", "rowNumber");

-- CreateIndex
CREATE INDEX "Broadcast_accountId_createdAt_idx" ON "Broadcast"("accountId", "createdAt");

-- CreateIndex
CREATE INDEX "BroadcastRecipient_status_claimedAt_idx" ON "BroadcastRecipient"("status", "claimedAt");

-- AddForeignKey
ALTER TABLE "ContactImportRow" ADD CONSTRAINT "ContactImportRow_importId_fkey" FOREIGN KEY ("importId") REFERENCES "ContactImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;


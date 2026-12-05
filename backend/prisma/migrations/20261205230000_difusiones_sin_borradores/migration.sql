-- Difusiones sin borradores (plan difusiones, R37 y R40–R42, tarea T09b). Migración ADITIVA: no borra tablas ni datos.
-- El valor `DRAFT` del tipo BroadcastStatus se queda en la base sin uso.

-- Una difusión nace SENDING o SCHEDULED: el estado ya no tiene valor por defecto.
ALTER TABLE "Broadcast" ALTER COLUMN "status" DROP DEFAULT;

-- AlterTable
ALTER TABLE "Broadcast" ADD COLUMN "requestKey" TEXT,
ADD COLUMN "excluded" JSONB NOT NULL DEFAULT '{}';

-- CreateIndex
CREATE UNIQUE INDEX "Broadcast_accountId_requestKey_key" ON "Broadcast"("accountId", "requestKey");

-- Mensajes destacados: el equipo marca un mensaje de un chat y queda guardado en la hoja de vida del contacto.
ALTER TABLE "Message" ADD COLUMN "starredAt" TIMESTAMP(3), ADD COLUMN "starredById" TEXT;
CREATE INDEX "Message_conversationId_starredAt_idx" ON "Message"("conversationId", "starredAt");

-- Recordatorios personales: un seguimiento que avisa a su responsable a la hora indicada (opcionalmente solo si el cliente no ha respondido).
ALTER TABLE "Task" ADD COLUMN "isReminder" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "onlyIfNoReply" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "remindedAt" TIMESTAMP(3);
CREATE INDEX "Task_isReminder_status_dueAt_idx" ON "Task"("isReminder", "status", "dueAt");

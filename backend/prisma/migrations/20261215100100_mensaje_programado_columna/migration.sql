-- Texto del mensaje programado (solo para el tipo TEXT).
ALTER TABLE "ScheduledReminder" ADD COLUMN "body" TEXT;

-- Un solo mensaje de texto activo (pendiente o enviándose) por conversación.
CREATE UNIQUE INDEX "ScheduledReminder_un_texto_activo_idx" ON "ScheduledReminder" ("conversationId") WHERE "kind" = 'TEXT' AND "status" IN ('PENDING', 'SENDING');

-- Resultado al cerrar, motivo y aprobación del descarte, tarea fijada e historial de cambios.
ALTER TABLE "Task" ADD COLUMN "outcome" TEXT,
ADD COLUMN "discardReason" TEXT,
ADD COLUMN "discardRequestedAt" TIMESTAMP(3),
ADD COLUMN "pinned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "history" JSONB;

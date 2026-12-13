-- Agenda: detalle, prioridad y repetición de cada tarea.
ALTER TABLE "Task" ADD COLUMN "notes" TEXT, ADD COLUMN "priority" TEXT, ADD COLUMN "repeat" TEXT;

-- A2 · Prueba de 5 días: anota el último aviso push enviado (día 4 o 5) para no repetirlo.
ALTER TABLE "Account" ADD COLUMN "pruebaAvisoDia" INTEGER NOT NULL DEFAULT 0;

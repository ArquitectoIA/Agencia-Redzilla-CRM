-- C2 · Primeros pasos. Dos columnas nuevas en Account, ambas con valor por defecto: las cuentas actuales quedan sin lista (false) y sin fecha (null).
ALTER TABLE "Account" ADD COLUMN "primerosPasosActivos" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Account" ADD COLUMN "iaRevisadaAt" TIMESTAMP(3);

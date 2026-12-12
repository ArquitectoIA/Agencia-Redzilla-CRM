-- Cada cuánto se renueva el plan de la cuenta: MENSUAL, TRIMESTRAL, SEMESTRAL o ANUAL.
ALTER TABLE "Account" ADD COLUMN "planPeriodo" TEXT NOT NULL DEFAULT 'MENSUAL';

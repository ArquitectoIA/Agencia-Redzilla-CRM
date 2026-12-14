-- D5 · IA de arranque: cuenta interna del equipo y tope diario por plan.
ALTER TABLE "Account" ADD COLUMN "internalTeam" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "PlanAiCap" (
    "plan" TEXT NOT NULL,
    "dailyCap" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlanAiCap_pkey" PRIMARY KEY ("plan")
);

-- Plan Básico: 400 llamadas al día (decidido por la persona responsable el 2026-12-14; se revisa con las primeras 10 cuentas).
INSERT INTO "PlanAiCap" ("plan", "dailyCap", "updatedAt") VALUES ('Básico', 400, CURRENT_TIMESTAMP);

-- Etiquetar o resumir un chat que atiende una persona no gasta el tope diario.
ALTER TABLE "AiUsage" ADD COLUMN "countsForCap" BOOLEAN NOT NULL DEFAULT true;

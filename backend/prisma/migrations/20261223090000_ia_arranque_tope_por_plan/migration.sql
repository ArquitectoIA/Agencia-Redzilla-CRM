-- D5 · IA de arranque: cuenta interna del equipo y tope diario por plan.
ALTER TABLE "Account" ADD COLUMN "internalTeam" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "PlanAiCap" (
    "plan" TEXT NOT NULL,
    "dailyCap" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlanAiCap_pkey" PRIMARY KEY ("plan")
);

-- Valor provisional del plan Básico: el mismo 300 que hoy da AI_PLATFORM_DAILY_CAP. PENDIENTE de confirmar por la persona responsable.
INSERT INTO "PlanAiCap" ("plan", "dailyCap", "updatedAt") VALUES ('Básico', 300, CURRENT_TIMESTAMP);

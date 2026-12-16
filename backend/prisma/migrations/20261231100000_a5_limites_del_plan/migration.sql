-- A5 · Límites del plan: topes de números, personas y contactos activos por plan, y el registro del aviso del 80 %.
CREATE TABLE "PlanLimit" (
    "plan" TEXT NOT NULL,
    "maxChannels" INTEGER NOT NULL,
    "maxUsers" INTEGER NOT NULL,
    "maxActiveContacts" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlanLimit_pkey" PRIMARY KEY ("plan")
);

-- Plan Básico: 1 número, 3 personas y 5.000 contactos activos (confirmado por la persona responsable el 2026-12-16).
INSERT INTO "PlanLimit" ("plan", "maxChannels", "maxUsers", "maxActiveContacts", "updatedAt") VALUES ('Básico', 1, 3, 5000, CURRENT_TIMESTAMP);

CREATE TABLE "PlanLimitAlert" (
    "accountId" TEXT NOT NULL,
    "limitKey" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanLimitAlert_pkey" PRIMARY KEY ("accountId","limitKey")
);

ALTER TABLE "PlanLimitAlert" ADD CONSTRAINT "PlanLimitAlert_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hoja de vida: pagos y cobros. Un cliente puede tener cobros recurrentes (suscripción o mensualidad) con fecha de corte, y se anotan sus pagos.
CREATE TABLE "PersonPlan" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'COP',
    "everyMonths" INTEGER NOT NULL DEFAULT 1,
    "dueDay" INTEGER NOT NULL,
    "nextDueAt" TIMESTAMP(3) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PersonPlan_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PersonPayment" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "planId" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'COP',
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cycles" INTEGER NOT NULL DEFAULT 1,
    "note" TEXT,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonPayment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PersonPlan_personId_idx" ON "PersonPlan"("personId");
CREATE INDEX "PersonPlan_accountId_active_nextDueAt_idx" ON "PersonPlan"("accountId", "active", "nextDueAt");
CREATE INDEX "PersonPayment_personId_paidAt_idx" ON "PersonPayment"("personId", "paidAt");
CREATE INDEX "PersonPayment_planId_idx" ON "PersonPayment"("planId");

ALTER TABLE "PersonPlan" ADD CONSTRAINT "PersonPlan_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PersonPayment" ADD CONSTRAINT "PersonPayment_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PersonPayment" ADD CONSTRAINT "PersonPayment_planId_fkey" FOREIGN KEY ("planId") REFERENCES "PersonPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

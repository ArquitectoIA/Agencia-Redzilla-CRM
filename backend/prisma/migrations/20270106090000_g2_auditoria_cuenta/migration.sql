-- G2 · Auditoría de la cuenta: quién actuó (persona, IA, Redzy o automático) y qué flujo lo originó.
ALTER TABLE "AuditLog" ADD COLUMN "actorKind" TEXT NOT NULL DEFAULT 'USER',
ADD COLUMN "sourceId" TEXT,
ADD COLUMN "sourceName" TEXT;

-- Lo ya guardado: sin autor y con cuenta = lo hizo el sistema; lo de Redzy y lo del equipo de la plataforma se separan.
UPDATE "AuditLog" SET "actorKind" = 'AUTOMATION' WHERE "actorId" IS NULL AND "accountId" IS NOT NULL;
UPDATE "AuditLog" SET "actorKind" = 'REDZY' WHERE "action" = 'redzy.action.executed';
UPDATE "AuditLog" SET "actorKind" = 'PLATFORM'
WHERE "action" IN ('account.suspended', 'account.trial_extended', 'account.activated', 'plan.updated')
   OR "action" LIKE 'support.%';

-- La lista de la cuenta se filtra por persona y por fecha.
CREATE INDEX "AuditLog_accountId_actorId_createdAt_idx" ON "AuditLog"("accountId", "actorId", "createdAt");

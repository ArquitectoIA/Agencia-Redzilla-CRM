-- «En seguimiento» (estrella de la hoja de vida), desde cuándo está en su estado actual, y llamadas que se registran al marcar.
ALTER TABLE "Person" ADD COLUMN "followUp" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Person" ADD COLUMN "statusChangedAt" TIMESTAMP(3);
CREATE INDEX "Person_accountId_followUp_idx" ON "Person"("accountId", "followUp");

ALTER TYPE "CallOutcome" ADD VALUE 'STARTED';

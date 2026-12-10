-- Registro interno de llamadas de la hoja de vida de cada contacto.
CREATE TYPE "CallDirection" AS ENUM ('OUTBOUND', 'INBOUND');
CREATE TYPE "CallOutcome" AS ENUM ('ANSWERED', 'NO_ANSWER', 'BUSY', 'VOICEMAIL', 'WRONG_NUMBER');

CREATE TABLE "PersonCall" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "direction" "CallDirection" NOT NULL DEFAULT 'OUTBOUND',
    "outcome" "CallOutcome" NOT NULL,
    "durationSec" INTEGER,
    "notes" TEXT,
    "calledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonCall_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PersonCall_personId_calledAt_idx" ON "PersonCall"("personId", "calledAt");
CREATE INDEX "PersonCall_accountId_userId_idx" ON "PersonCall"("accountId", "userId");

ALTER TABLE "PersonCall" ADD CONSTRAINT "PersonCall_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

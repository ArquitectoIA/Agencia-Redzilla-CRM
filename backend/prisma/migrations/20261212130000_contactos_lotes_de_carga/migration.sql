-- Cada carga manual de contactos guarda a quiénes creó, para poder deshacerla durante unos minutos.
CREATE TABLE "ContactImportBatch" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "personIds" TEXT[],
    "created" INTEGER NOT NULL,
    "undoneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactImportBatch_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ContactImportBatch_accountId_createdAt_idx" ON "ContactImportBatch"("accountId", "createdAt");

ALTER TABLE "ContactImportBatch" ADD CONSTRAINT "ContactImportBatch_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

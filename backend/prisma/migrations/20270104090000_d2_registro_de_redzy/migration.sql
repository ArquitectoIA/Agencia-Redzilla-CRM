-- D2 · Registro de lo que hizo Redzy (con lo necesario para deshacerlo). Tabla nueva: no toca ninguna existente.
CREATE TYPE "RedzyActionStatus" AS ENUM ('DONE', 'UNDONE');

CREATE TABLE "RedzyAction" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "affected" INTEGER NOT NULL,
    "approvedById" TEXT NOT NULL,
    "reversible" BOOLEAN NOT NULL DEFAULT false,
    "undoData" JSONB,
    "status" "RedzyActionStatus" NOT NULL DEFAULT 'DONE',
    "undoneById" TEXT,
    "undoneAt" TIMESTAMP(3),
    "undoneCount" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RedzyAction_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RedzyAction_accountId_createdAt_idx" ON "RedzyAction"("accountId", "createdAt");

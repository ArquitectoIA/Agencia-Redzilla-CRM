-- D6 · Llaves de IA de la plataforma: una principal y una de respaldo por proveedor, cifradas, con su historial de cambios.
CREATE TABLE "PlatformAiKey" (
    "provider" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "keyEnc" TEXT NOT NULL,
    "last4" TEXT NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastTestOk" BOOLEAN,
    "lastTestAt" TIMESTAMP(3),

    CONSTRAINT "PlatformAiKey_pkey" PRIMARY KEY ("provider","slot")
);

CREATE TABLE "PlatformAiKeyChange" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "ok" BOOLEAN,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformAiKeyChange_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PlatformAiKeyChange_provider_createdAt_idx" ON "PlatformAiKeyChange"("provider", "createdAt");

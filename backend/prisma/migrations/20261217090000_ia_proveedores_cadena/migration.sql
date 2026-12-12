-- AlterTable
ALTER TABLE "AiUsage" ADD COLUMN     "usesPlatformKey" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "AiProviderStep" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "apiKey" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiProviderStep_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AiProviderStep_accountId_position_key" ON "AiProviderStep"("accountId", "position");

-- AddForeignKey
ALTER TABLE "AiProviderStep" ADD CONSTRAINT "AiProviderStep_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- COPIA_INICIO
-- Principal y respaldo de cada cuenta pasan a ser sus dos primeros pasos. Las llaves se copian tal como están (ya cifradas).
-- Un proveedor de prueba (mock) no se copia: esas cuentas usarán la cadena por defecto. Las columnas viejas se conservan.
INSERT INTO "AiProviderStep" ("id", "accountId", "position", "provider", "model", "apiKey", "updatedAt")
SELECT 'ps_' || md5("accountId" || ':0'), "accountId", 0, "primaryProvider", "primaryModel", "primaryApiKey", CURRENT_TIMESTAMP
FROM "AiAgentConfig" WHERE "primaryProvider" <> 'mock';

INSERT INTO "AiProviderStep" ("id", "accountId", "position", "provider", "model", "apiKey", "updatedAt")
SELECT 'ps_' || md5("accountId" || ':1'), "accountId",
       (SELECT COUNT(*) FROM "AiProviderStep" s WHERE s."accountId" = c."accountId"),
       "fallbackProvider", "fallbackModel", "fallbackApiKey", CURRENT_TIMESTAMP
FROM "AiAgentConfig" c WHERE "fallbackProvider" <> 'mock';
-- COPIA_FIN

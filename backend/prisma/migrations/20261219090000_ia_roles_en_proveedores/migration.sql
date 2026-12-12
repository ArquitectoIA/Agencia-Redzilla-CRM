-- Dos roles para la cadena de proveedores de IA: atención al cliente (la que habla con el cliente) y trabajo interno.
-- Aditiva: todos los pasos que ya existen quedan como atención al cliente, con la misma posición y la misma llave.

CREATE TYPE "AiProviderRole" AS ENUM ('ATENCION', 'INTERNO');

ALTER TABLE "AiProviderStep" ADD COLUMN "role" "AiProviderRole" NOT NULL DEFAULT 'ATENCION';

DROP INDEX "AiProviderStep_accountId_position_key";
CREATE UNIQUE INDEX "AiProviderStep_accountId_role_position_key" ON "AiProviderStep"("accountId", "role", "position");

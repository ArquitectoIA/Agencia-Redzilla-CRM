-- Identificador de envío del cliente: evita mensajes duplicados al reintentar un envío.
ALTER TABLE "Message" ADD COLUMN "clientId" TEXT;

CREATE UNIQUE INDEX "Message_accountId_conversationId_clientId_key" ON "Message"("accountId", "conversationId", "clientId");

-- E2: preguntas con botones en los flujos. Solo suma dos columnas nulas y un índice a AutomationRun; no toca datos.

ALTER TABLE "AutomationRun" ADD COLUMN "awaitingNodeId" TEXT,
ADD COLUMN "pending" JSONB;

CREATE INDEX "AutomationRun_accountId_conversationId_awaitingNodeId_idx" ON "AutomationRun"("accountId", "conversationId", "awaitingNodeId");

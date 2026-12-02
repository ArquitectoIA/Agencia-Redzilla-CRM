-- CreateTable
CREATE TABLE "ConversationUserState" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "lastReadAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "markedUnread" BOOLEAN NOT NULL DEFAULT false,
    "pinnedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConversationUserState_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ConversationUserState_accountId_userId_pinnedAt_idx" ON "ConversationUserState"("accountId", "userId", "pinnedAt");

-- CreateIndex
CREATE INDEX "ConversationUserState_conversationId_idx" ON "ConversationUserState"("conversationId");

-- CreateIndex
CREATE UNIQUE INDEX "ConversationUserState_userId_conversationId_key" ON "ConversationUserState"("userId", "conversationId");

-- AddForeignKey
ALTER TABLE "ConversationUserState" ADD CONSTRAINT "ConversationUserState_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationUserState" ADD CONSTRAINT "ConversationUserState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationUserState" ADD CONSTRAINT "ConversationUserState_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Respaldo (D6): todo lo que ya existe arranca como leído para cada miembro de la cuenta,
-- para que el histórico no aparezca como «nuevo». Lo que llegue después sí cuenta.
INSERT INTO "ConversationUserState" ("id", "accountId", "userId", "conversationId", "lastReadAt", "markedUnread", "updatedAt")
SELECT md5(random()::text || clock_timestamp()::text || m."userId" || c."id"), c."accountId", m."userId", c."id", CURRENT_TIMESTAMP, false, CURRENT_TIMESTAMP
FROM "Conversation" c
JOIN "Membership" m ON m."accountId" = c."accountId";

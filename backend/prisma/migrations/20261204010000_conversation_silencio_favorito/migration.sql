-- Cada persona puede marcar un chat como favorito y silenciarlo (8 horas, 1 semana o siempre). Son de la persona, no del equipo.
ALTER TABLE "ConversationUserState" ADD COLUMN "favoritedAt" TIMESTAMP(3),
ADD COLUMN "mutedUntil" TIMESTAMP(3),
ADD COLUMN "mutedForever" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "ConversationUserState_accountId_userId_favoritedAt_idx" ON "ConversationUserState"("accountId", "userId", "favoritedAt");

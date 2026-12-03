-- Cada persona del equipo puede archivar conversaciones de su lista (personal, como fijar).
ALTER TABLE "ConversationUserState" ADD COLUMN "archivedAt" TIMESTAMP(3);

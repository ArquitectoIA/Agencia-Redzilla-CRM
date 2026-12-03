-- El borrador de respuesta sin enviar se guarda por persona del equipo, para verlo en cualquier dispositivo.
ALTER TABLE "ConversationUserState" ADD COLUMN "draft" TEXT;

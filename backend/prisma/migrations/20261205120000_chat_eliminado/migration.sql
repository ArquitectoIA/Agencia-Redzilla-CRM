-- «Eliminar chat»: el chat queda vacío y oculto de la bandeja (como en WhatsApp); aparece al buscar a la persona o si escribe.
ALTER TABLE "Conversation" ADD COLUMN "hiddenAt" TIMESTAMP(3);

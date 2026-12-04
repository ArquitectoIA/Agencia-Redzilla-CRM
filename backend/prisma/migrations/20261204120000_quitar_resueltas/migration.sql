-- Se quitó «resolver» de la bandeja: los chats que estaban resueltos vuelven a verse como abiertos (sin avisos pendientes:
-- al resolverlos ya se les quitó el reloj de respuesta). El valor RESOLVED del enum se conserva por la API pública.
UPDATE "Conversation" SET "status" = 'OPEN' WHERE "status" = 'RESOLVED';

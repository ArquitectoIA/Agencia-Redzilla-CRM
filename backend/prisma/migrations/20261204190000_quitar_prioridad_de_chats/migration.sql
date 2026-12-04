-- La bandeja ya no sube arriba los chats sin asignar (la «prioridad» se quedaba puesta para siempre y esos chats no
-- bajaban aunque llegaran mensajes nuevos). Se limpia la que ya había quedado pegada. La columna se conserva por la API pública.
UPDATE "Conversation" SET "priority" = 0 WHERE "priority" <> 0;

-- El registro de cambios de la hoja de vida busca por entidad. Índice hash: un btree se rompe con identificadores muy largos (límite de ~2.700 bytes por fila).
CREATE INDEX "AuditLog_entityId_idx" ON "AuditLog" USING HASH ("entityId");

-- El registro de cambios de la hoja de vida busca por entidad (la persona y sus oportunidades): sin este índice recorría toda la auditoría de la cuenta.
CREATE INDEX "AuditLog_accountId_entity_entityId_idx" ON "AuditLog"("accountId", "entity", "entityId");

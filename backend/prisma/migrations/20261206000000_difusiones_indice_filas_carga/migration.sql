-- Difusiones v2, T16: índice para la limpieza por antigüedad de las filas de una carga (R24). Migración ADITIVA: solo crea un índice.

-- CreateIndex
CREATE INDEX "ContactImportRow_createdAt_idx" ON "ContactImportRow"("createdAt");

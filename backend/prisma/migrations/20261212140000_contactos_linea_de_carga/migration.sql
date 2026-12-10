-- La línea (número o cuenta conectada) a la que se cargó un contacto al importarlo. Así aparece en la pestaña de esa línea aunque aún no haya chateado.
ALTER TABLE "Person" ADD COLUMN "lineId" TEXT;
CREATE INDEX "Person_accountId_lineId_idx" ON "Person"("accountId", "lineId");
ALTER TABLE "Person" ADD CONSTRAINT "Person_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "ChannelConnection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Y la línea que reciben los contactos de una fuente automática.
ALTER TABLE "ContactImportSource" ADD COLUMN "channelId" TEXT;

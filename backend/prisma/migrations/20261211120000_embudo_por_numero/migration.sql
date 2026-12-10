-- Un embudo por número: cada canal conectado (número de WhatsApp, página, bot…) puede tener como máximo un embudo.
-- Los embudos que ya existen quedan sin número (no se toca nada); en Postgres varios NULL no chocan en el índice único.
ALTER TABLE "Pipeline" ADD COLUMN "channelId" TEXT;

CREATE UNIQUE INDEX "Pipeline_channelId_key" ON "Pipeline"("channelId");

ALTER TABLE "Pipeline" ADD CONSTRAINT "Pipeline_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChannelConnection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

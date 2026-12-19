-- B2 · Coexistencia: dos marcas en el mensaje. `fromPhone`: lo envió la persona desde la app WhatsApp Business del teléfono.
-- `imported`: vino del historial que Meta entrega al conectar. Columnas nuevas con valor por defecto: no tocan los mensajes existentes.
ALTER TABLE "Message" ADD COLUMN "fromPhone" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "imported" BOOLEAN NOT NULL DEFAULT false;

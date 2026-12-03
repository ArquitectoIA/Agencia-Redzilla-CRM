-- Búsqueda de la bandeja dentro de los mensajes (P0-5): un índice de trigramas hace rápida la búsqueda de texto parcial
-- («descuento» dentro de una frase) sin recorrer todos los mensajes. pg_trgm es una extensión de confianza de PostgreSQL:
-- la puede crear el dueño de la base. No cambia ni borra datos; para revertir basta borrar el índice.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateIndex
CREATE INDEX "Message_body_trgm_idx" ON "Message" USING GIN ("body" gin_trgm_ops);

-- Usuario de WhatsApp (@usuario) como identificador de solo lectura. Migración ADITIVA: solo añade un valor al tipo.
-- No cambia filas ni columnas; los clientes que ya existen lo recibirán cuando vuelvan a escribir.

-- AlterEnum
ALTER TYPE "IdentifierType" ADD VALUE 'WA_USERNAME';

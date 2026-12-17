-- AlterTable
ALTER TABLE "User" ADD COLUMN "bienvenidaVistaAt" TIMESTAMP(3);

-- Quien ya existe al desplegar no ve la bienvenida: se la da por vista (C1).
UPDATE "User" SET "bienvenidaVistaAt" = CURRENT_TIMESTAMP;

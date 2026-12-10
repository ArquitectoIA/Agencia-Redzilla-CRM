-- Interruptor de los tiempos de respuesta: las cuentas que ya existen los siguen teniendo encendidos.
ALTER TABLE "Account" ADD COLUMN "slaEnabled" BOOLEAN NOT NULL DEFAULT true;

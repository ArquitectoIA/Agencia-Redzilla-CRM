-- Plan de suscripción de cada cuenta (se muestra en el menú lateral).
ALTER TABLE "Account" ADD COLUMN "plan" TEXT NOT NULL DEFAULT 'Básico';

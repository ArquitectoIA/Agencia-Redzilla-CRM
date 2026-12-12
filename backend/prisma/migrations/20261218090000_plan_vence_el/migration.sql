-- Fecha de corte del plan de la cuenta (la fija el panel central). Sin fecha, el plan se muestra al día.
ALTER TABLE "Account" ADD COLUMN "planVenceEl" TIMESTAMP(3);

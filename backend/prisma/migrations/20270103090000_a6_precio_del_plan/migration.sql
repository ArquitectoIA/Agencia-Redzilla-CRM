-- A6 · Precio mensual de cada plan, editable desde el administrador. Vacío = «por definir» (no se cobra).
ALTER TABLE "PlanLimit" ADD COLUMN "monthlyPriceCop" INTEGER;

-- Plan Básico: 80.000 pesos al mes, el valor que ya se cobraba desde A3: el cobro no cambia al migrar.
UPDATE "PlanLimit" SET "monthlyPriceCop" = 80000 WHERE "plan" = 'Básico';

-- C2 · Cuándo la cuenta completó los primeros pasos (la lista no vuelve a salir). Una columna nueva, opcional: no toca datos existentes.
ALTER TABLE "Account" ADD COLUMN "primerosPasosCompletadosAt" TIMESTAMP(3);

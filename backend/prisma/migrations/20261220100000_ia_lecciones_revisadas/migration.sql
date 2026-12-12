-- La IA aprende de verdad: marca las sugerencias que ya se le mostraron a la IA de lecciones, hayan dado lección o no,
-- para no repetir el mismo gasto cada día. Aditiva: columna opcional sin valor para las filas existentes.

ALTER TABLE "AiSuggestion" ADD COLUMN "lessonReviewedAt" TIMESTAMP(3);

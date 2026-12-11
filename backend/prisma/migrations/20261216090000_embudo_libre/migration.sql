-- Tipo de embudo (ventas o libre) y columnas libres (de proceso).
CREATE TYPE "PipelineKind" AS ENUM ('SALES', 'FREE');
ALTER TABLE "Pipeline" ADD COLUMN "kind" "PipelineKind" NOT NULL DEFAULT 'SALES';
ALTER TABLE "Stage" ADD COLUMN "flow" BOOLEAN NOT NULL DEFAULT false;

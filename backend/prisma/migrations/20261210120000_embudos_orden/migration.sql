-- Orden de las pestañas de embudos: arrastrables. Los que ya existen conservan el orden en que se crearon.
ALTER TABLE "Pipeline" ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0;
UPDATE "Pipeline" p SET "position" = r.rn FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY "accountId" ORDER BY "createdAt", id) - 1 AS rn FROM "Pipeline") r WHERE p.id = r.id;

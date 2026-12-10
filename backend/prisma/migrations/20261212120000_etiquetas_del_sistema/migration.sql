-- Etiquetas «del sistema»: cinco etiquetas de fábrica por cuenta, con clave estable. Se pueden renombrar y recolorar, no borrar.
ALTER TABLE "Tag" ADD COLUMN "systemKey" TEXT;

-- 1) Si la cuenta ya tiene una etiqueta con el nombre de fábrica, se adopta (conserva su color y sus contactos).
UPDATE "Tag" SET "systemKey" = 'QUIERE_COMPRAR' WHERE "name" = 'Quiere comprar';
UPDATE "Tag" SET "systemKey" = 'PIDE_PRECIO' WHERE "name" = 'Pide precio';
UPDATE "Tag" SET "systemKey" = 'TIENE_DUDA' WHERE "name" = 'Tiene una duda';
UPDATE "Tag" SET "systemKey" = 'RECLAMO' WHERE "name" = 'Reclamo o queja';
UPDATE "Tag" SET "systemKey" = 'URGENTE' WHERE "name" = 'Urgente';

CREATE UNIQUE INDEX "Tag_accountId_systemKey_key" ON "Tag"("accountId", "systemKey");

-- 2) A cada cuenta le falta crear las que no adoptó.
INSERT INTO "Tag" ("id", "accountId", "name", "color", "category", "systemKey", "createdAt")
SELECT 'tsys' || substr(md5(a."id" || f."key"), 1, 20), a."id", f."name", f."color", 'sistema', f."key", now()
FROM "Account" a
CROSS JOIN (VALUES
  ('QUIERE_COMPRAR', 'Quiere comprar', '#16a34a'),
  ('PIDE_PRECIO', 'Pide precio', '#f59e0b'),
  ('TIENE_DUDA', 'Tiene una duda', '#3b82f6'),
  ('RECLAMO', 'Reclamo o queja', '#dc2626'),
  ('URGENTE', 'Urgente', '#ea580c')
) AS f("key", "name", "color")
WHERE NOT EXISTS (SELECT 1 FROM "Tag" t WHERE t."accountId" = a."id" AND t."systemKey" = f."key");

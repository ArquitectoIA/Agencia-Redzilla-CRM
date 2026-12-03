-- Alta manual de contactos con nombre, apellidos y género por separado (todo opcional).
CREATE TYPE "PersonGender" AS ENUM ('FEMALE', 'MALE', 'OTHER');

ALTER TABLE "Person"
  ADD COLUMN "firstName" TEXT,
  ADD COLUMN "lastName" TEXT,
  ADD COLUMN "gender" "PersonGender";

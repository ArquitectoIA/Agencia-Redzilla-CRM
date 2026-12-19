-- C4 · Cuándo la persona terminó o saltó el tour de bienvenida. Columna nueva y opcional: no toca lo que ya existe.
ALTER TABLE "User" ADD COLUMN "tourVistoAt" TIMESTAMP(3);

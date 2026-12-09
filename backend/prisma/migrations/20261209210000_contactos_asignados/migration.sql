-- Asignación a varias personas: el responsable principal sigue en "Person"."ownerId"; aquí van las personas adicionales.
CREATE TABLE "PersonAssignee" (
    "personId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonAssignee_pkey" PRIMARY KEY ("personId","userId")
);

CREATE INDEX "PersonAssignee_accountId_userId_idx" ON "PersonAssignee"("accountId", "userId");

ALTER TABLE "PersonAssignee" ADD CONSTRAINT "PersonAssignee_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A8 · Ingreso con Google.
-- La contraseña pasa a ser opcional: quien entra con Google puede no tener una.
ALTER TABLE "User" ALTER COLUMN "passwordHash" DROP NOT NULL;

-- Con qué cuenta externa entra cada persona.
CREATE TABLE "AuthIdentity" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthIdentity_pkey" PRIMARY KEY ("id")
);

-- Primer ingreso con Google a la espera del nombre del negocio.
CREATE TABLE "PendingGoogleSignup" (
    "id" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingGoogleSignup_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AuthIdentity_provider_subject_key" ON "AuthIdentity"("provider", "subject");
CREATE UNIQUE INDEX "AuthIdentity_userId_provider_key" ON "AuthIdentity"("userId", "provider");
CREATE UNIQUE INDEX "PendingGoogleSignup_tokenHash_key" ON "PendingGoogleSignup"("tokenHash");
CREATE INDEX "PendingGoogleSignup_email_idx" ON "PendingGoogleSignup"("email");
CREATE INDEX "PendingGoogleSignup_expiresAt_idx" ON "PendingGoogleSignup"("expiresAt");

ALTER TABLE "AuthIdentity" ADD CONSTRAINT "AuthIdentity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A9 · Ingreso con Facebook: primer ingreso a la espera de demostrar el correo con un código.
CREATE TABLE "PendingFacebookSignup" (
    "id" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "facebookEmail" TEXT,
    "email" TEXT,
    "businessName" TEXT,
    "tokenHash" TEXT NOT NULL,
    "codeHash" TEXT,
    "sends" INTEGER NOT NULL DEFAULT 0,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "codeExpiresAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingFacebookSignup_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PendingFacebookSignup_tokenHash_key" ON "PendingFacebookSignup"("tokenHash");
CREATE INDEX "PendingFacebookSignup_email_idx" ON "PendingFacebookSignup"("email");
CREATE INDEX "PendingFacebookSignup_expiresAt_idx" ON "PendingFacebookSignup"("expiresAt");

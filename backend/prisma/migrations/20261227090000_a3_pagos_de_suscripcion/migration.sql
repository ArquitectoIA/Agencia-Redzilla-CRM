-- A3 · Pagos de la suscripción con Bold: un renglón por intento de pago de cada cuenta.
CREATE TABLE "SubscriptionPayment" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "amountCop" INTEGER NOT NULL,
    "months" INTEGER NOT NULL DEFAULT 1,
    "boldPaymentId" TEXT,
    "boldEventId" TEXT,
    "checkoutUrl" TEXT,
    "periodStart" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "receiptSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriptionPayment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SubscriptionPayment_reference_key" ON "SubscriptionPayment"("reference");
CREATE UNIQUE INDEX "SubscriptionPayment_boldEventId_key" ON "SubscriptionPayment"("boldEventId");
CREATE INDEX "SubscriptionPayment_accountId_createdAt_idx" ON "SubscriptionPayment"("accountId", "createdAt");

ALTER TABLE "SubscriptionPayment" ADD CONSTRAINT "SubscriptionPayment_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "VideoVisto" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VideoVisto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VideoVisto_accountId_userId_idx" ON "VideoVisto"("accountId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "VideoVisto_accountId_userId_videoId_key" ON "VideoVisto"("accountId", "userId", "videoId");

-- AddForeignKey
ALTER TABLE "VideoVisto" ADD CONSTRAINT "VideoVisto_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VideoVisto" ADD CONSTRAINT "VideoVisto_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


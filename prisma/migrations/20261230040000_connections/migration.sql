-- AlterTable
ALTER TABLE "Person" ADD COLUMN     "sourceKey" TEXT;

-- CreateTable
CREATE TABLE "Gmail" (
    "owner" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "credential" TEXT NOT NULL,
    "automatic" BOOLEAN NOT NULL DEFAULT false,
    "reconnect" BOOLEAN NOT NULL DEFAULT false,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Gmail_pkey" PRIMARY KEY ("owner")
);

-- CreateIndex
CREATE UNIQUE INDEX "Person_owner_sourceKey_key" ON "Person"("owner", "sourceKey");

-- AddForeignKey
ALTER TABLE "Gmail" ADD CONSTRAINT "Gmail_owner_fkey" FOREIGN KEY ("owner") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

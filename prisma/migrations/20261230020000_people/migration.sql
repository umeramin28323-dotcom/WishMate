-- DropForeignKey
ALTER TABLE "Wish" DROP CONSTRAINT "Wish_assignmentId_fkey";

-- DropForeignKey
ALTER TABLE "Delivery" DROP CONSTRAINT "Delivery_wishId_fkey";

-- AlterTable
ALTER TABLE "Assignment" ADD COLUMN     "annual" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "eventId" TEXT,
ADD COLUMN     "leapMarch" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "personId" TEXT,
ADD COLUMN     "personalDate" TEXT;

-- CreateTable
CREATE TABLE "Relationship" (
    "id" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL DEFAULT 'auto',

    CONSTRAINT "Relationship_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Person" (
    "id" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nickname" TEXT,
    "gender" TEXT NOT NULL,
    "relationshipId" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "birthDay" INTEGER,
    "birthMonth" INTEGER,
    "birthYear" INTEGER,
    "ageGroup" TEXT,
    "zone" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "tone" TEXT NOT NULL,
    "favourite" BOOLEAN NOT NULL,
    "paused" BOOLEAN NOT NULL,
    "leapMarch" BOOLEAN NOT NULL,

    CONSTRAINT "Person_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Occasion" (
    "id" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "date" TEXT,
    "confirmed" BOOLEAN NOT NULL,
    "community" TEXT,
    "occurrence" TEXT NOT NULL,
    "minute" INTEGER NOT NULL,
    "annual" BOOLEAN NOT NULL,
    "active" BOOLEAN NOT NULL,

    CONSTRAINT "Occasion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Relationship_owner_name_key" ON "Relationship"("owner", "name");

-- CreateIndex
CREATE INDEX "Person_owner_name_idx" ON "Person"("owner", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Person_owner_phone_key" ON "Person"("owner", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "Person_owner_email_key" ON "Person"("owner", "email");

-- CreateIndex
CREATE UNIQUE INDEX "Occasion_owner_name_key" ON "Occasion"("owner", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Assignment_personId_eventId_key" ON "Assignment"("personId", "eventId");

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Occasion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Wish" ADD CONSTRAINT "Wish_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_wishId_fkey" FOREIGN KEY ("wishId") REFERENCES "Wish"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Relationship" ADD CONSTRAINT "Relationship_owner_fkey" FOREIGN KEY ("owner") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Person" ADD CONSTRAINT "Person_owner_fkey" FOREIGN KEY ("owner") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Person" ADD CONSTRAINT "Person_relationshipId_fkey" FOREIGN KEY ("relationshipId") REFERENCES "Relationship"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Occasion" ADD CONSTRAINT "Occasion_owner_fkey" FOREIGN KEY ("owner") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

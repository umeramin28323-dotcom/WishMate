CREATE TABLE "Assignment" (
  "id" TEXT PRIMARY KEY,
  "owner" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "zone" TEXT NOT NULL DEFAULT 'Asia/Karachi',
  "active" BOOLEAN NOT NULL DEFAULT true,
  "event" TEXT NOT NULL,
  "birthMonth" INTEGER,
  "birthDay" INTEGER,
  "occurrence" TEXT,
  "sharedDate" TEXT,
  "confirmed" BOOLEAN NOT NULL DEFAULT false,
  "startDate" TEXT NOT NULL,
  "minute" INTEGER NOT NULL CHECK ("minute" BETWEEN 0 AND 1439),
  "channels" TEXT[]
);
CREATE TABLE "Wish" (
  "id" TEXT PRIMARY KEY,
  "assignmentId" TEXT NOT NULL REFERENCES "Assignment"("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "body" TEXT NOT NULL,
  "localDate" TEXT NOT NULL
);
CREATE TABLE "Delivery" (
  "id" TEXT PRIMARY KEY,
  "wishId" TEXT NOT NULL REFERENCES "Wish"("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "channel" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "next" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "Delivery_wishId_channel_key" ON "Delivery"("wishId","channel");
CREATE INDEX "Delivery_status_next_idx" ON "Delivery"("status","next");
CREATE TABLE "Tick" ("id" TEXT PRIMARY KEY, "expires" TIMESTAMP(3) NOT NULL);

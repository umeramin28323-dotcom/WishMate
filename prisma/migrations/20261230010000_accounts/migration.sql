CREATE TABLE "Account" (
  "id" TEXT PRIMARY KEY,
  "googleSub" TEXT UNIQUE,
  "theme" TEXT NOT NULL DEFAULT 'system',
  "language" TEXT NOT NULL DEFAULT 'roman-ur',
  "zone" TEXT NOT NULL DEFAULT 'Asia/Karachi'
);
-- Existing demo owners cannot log in or be claimed via Google.
INSERT INTO "Account" ("id") SELECT DISTINCT "owner" FROM "Assignment";
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_owner_fkey"
  FOREIGN KEY ("owner") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Assignment_owner_idx" ON "Assignment"("owner");
CREATE TABLE "Session" (
  "digest" TEXT PRIMARY KEY,
  "owner" TEXT NOT NULL REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "expires" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "Session_owner_idx" ON "Session"("owner");
CREATE INDEX "Session_expires_idx" ON "Session"("expires");
CREATE TABLE "StarterMessage" (
  "event" TEXT NOT NULL,
  "language" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  PRIMARY KEY ("event","language")
);

-- myDATA (AADE, Greece): per-branch fiskaltrust CloudCashbox settings.
-- Additive. Nothing changes for branches that never enable it.
CREATE TABLE "mydata_settings" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "cashboxId" TEXT NOT NULL,
    "accessTokenEncrypted" BYTEA,
    "accessTokenHint" TEXT,
    "providerUrl" TEXT,
    "queueId" TEXT,
    "vatNumber" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mydata_settings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "mydata_settings_branchId_key" ON "mydata_settings"("branchId");

ALTER TABLE "mydata_settings" ADD CONSTRAINT "mydata_settings_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

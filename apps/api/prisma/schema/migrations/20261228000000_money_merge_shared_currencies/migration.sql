-- Merging two accounts that both hold a currency: the source's row of it moves to the other account
-- and points at the row it went into. Posted entries keep pointing where they were posted (rule 4).

-- AlterTable
ALTER TABLE "money_sub_account" ADD COLUMN     "mergedIntoId" TEXT;

-- DropIndex
DROP INDEX "money_sub_account_accountId_commodityId_key";

-- CreateIndex
CREATE INDEX "money_sub_account_accountId_commodityId_idx" ON "money_sub_account"("accountId", "commodityId");

-- CreateIndex
CREATE INDEX "money_sub_account_mergedIntoId_idx" ON "money_sub_account"("mergedIntoId");

-- AddForeignKey
ALTER TABLE "money_sub_account" ADD CONSTRAINT "money_sub_account_mergedIntoId_fkey" FOREIGN KEY ("mergedIntoId") REFERENCES "money_sub_account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---- hand-written below ------------------------------------------------------------------

-- One row in use per account and currency or asset, as before; the rows merged into it are beside it.
CREATE UNIQUE INDEX "money_sub_account_one_in_use" ON "money_sub_account" ("accountId", "commodityId") WHERE "mergedIntoId" IS NULL;
ALTER TABLE "money_sub_account" ADD CONSTRAINT "money_sub_account_not_into_itself" CHECK ("mergedIntoId" <> "id");

-- CreateTable
CREATE TABLE "Shop" (
    "shop" TEXT NOT NULL PRIMARY KEY,
    "installedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ProductCost" (
    "shop" TEXT NOT NULL,
    "product" TEXT NOT NULL,
    "fromDate" TEXT NOT NULL,
    "unitCostOre" INTEGER NOT NULL,

    PRIMARY KEY ("shop", "product", "fromDate")
);


-- Tidligere gemte priser var ikke efterprøvet og må ikke vises som faktiske.
DELETE FROM "CostSnapshot";

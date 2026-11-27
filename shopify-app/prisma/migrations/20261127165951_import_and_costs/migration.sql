-- CreateTable
CREATE TABLE "ShippingCost" (
    "shop" TEXT NOT NULL,
    "orderName" TEXT NOT NULL,
    "shippingOre" INTEGER NOT NULL,
    "packagingOre" INTEGER,
    "pickPackOre" INTEGER,

    PRIMARY KEY ("shop", "orderName")
);

-- CreateTable
CREATE TABLE "AdSpend" (
    "shop" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "ore" INTEGER NOT NULL,

    PRIMARY KEY ("shop", "date", "channel")
);

-- CreateTable
CREATE TABLE "CostSnapshot" (
    "shop" TEXT NOT NULL,
    "lineItemId" TEXT NOT NULL,
    "unitCostOre" INTEGER NOT NULL,

    PRIMARY KEY ("shop", "lineItemId")
);

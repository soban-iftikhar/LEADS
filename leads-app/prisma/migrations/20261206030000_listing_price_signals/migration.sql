-- Market intelligence: per-listing price position against the area's 30-day median
-- (ListingPriceSignal). Written by python-service leads/intel after each crawl.

-- CreateTable
CREATE TABLE "intel"."listing_price_signals" (
    "master_listing_id" UUID NOT NULL,
    "locality_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "size_band" TEXT NOT NULL,
    "price_per_marla" DECIMAL(16,2) NOT NULL,
    "baseline_per_marla" DECIMAL(16,2) NOT NULL,
    "deviation_pct" DECIMAL(8,2) NOT NULL,
    "label" TEXT NOT NULL,
    "confidence" TEXT NOT NULL,
    "sample_size" INTEGER NOT NULL,
    "day" DATE NOT NULL,
    "computed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_price_signals_pkey" PRIMARY KEY ("master_listing_id")
);

-- CreateIndex
CREATE INDEX "listing_price_signals_label_confidence_idx" ON "intel"."listing_price_signals"("label", "confidence");

-- CreateIndex
CREATE INDEX "listing_price_signals_locality_id_category_size_band_idx" ON "intel"."listing_price_signals"("locality_id", "category", "size_band");

-- AddForeignKey
ALTER TABLE "intel"."listing_price_signals" ADD CONSTRAINT "listing_price_signals_master_listing_id_fkey" FOREIGN KEY ("master_listing_id") REFERENCES "master"."listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

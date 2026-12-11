-- ML predictions per active portal listing (ListingPrediction), written by python-service leads/ml.

-- CreateTable
CREATE TABLE "intel"."listing_predictions" (
    "master_listing_id" UUID NOT NULL,
    "predicted_price_pkr" BIGINT,
    "price_low_pkr" BIGINT,
    "price_high_pkr" BIGINT,
    "price_deviation_pct" DECIMAL(10,2),
    "exit_prob_30d" DECIMAL(5,4),
    "hot_label" TEXT,
    "price_model_version" TEXT,
    "hot_model_version" TEXT,
    "computed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_predictions_pkey" PRIMARY KEY ("master_listing_id")
);

-- CreateIndex
CREATE INDEX "listing_predictions_hot_label_idx" ON "intel"."listing_predictions"("hot_label");

-- AddForeignKey
ALTER TABLE "intel"."listing_predictions" ADD CONSTRAINT "listing_predictions_master_listing_id_fkey" FOREIGN KEY ("master_listing_id") REFERENCES "master"."listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Exit tracker events (python-service leads/lifecycle): EXIT when a portal took the ad
-- down, EXIT_SUSPECT for a first redirect that a later check must confirm.
ALTER TABLE "master"."listing_events" DROP CONSTRAINT "listing_events_type_check";
ALTER TABLE "master"."listing_events" ADD CONSTRAINT "listing_events_type_check"
  CHECK ("type" IN ('PRICE_CHANGE', 'EDIT', 'EXIT', 'EXIT_SUSPECT'));

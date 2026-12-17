-- CreateTable
CREATE TABLE "intel"."duplicate_pairs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "listing_a_id" UUID NOT NULL,
    "listing_b_id" UUID NOT NULL,
    "score" DECIMAL(8,2) NOT NULL,
    "evidence" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "model_version" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "duplicate_pairs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "duplicate_pairs_status_score_idx" ON "intel"."duplicate_pairs"("status", "score");

-- CreateIndex
CREATE UNIQUE INDEX "duplicate_pairs_listing_a_id_listing_b_id_key" ON "intel"."duplicate_pairs"("listing_a_id", "listing_b_id");

-- AddForeignKey
ALTER TABLE "intel"."duplicate_pairs" ADD CONSTRAINT "duplicate_pairs_listing_a_id_fkey" FOREIGN KEY ("listing_a_id") REFERENCES "master"."listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intel"."duplicate_pairs" ADD CONSTRAINT "duplicate_pairs_listing_b_id_fkey" FOREIGN KEY ("listing_b_id") REFERENCES "master"."listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

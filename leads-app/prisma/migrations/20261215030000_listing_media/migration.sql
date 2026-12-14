-- Videos and documents buyers may open on the property page (DR-54)
CREATE TYPE "app"."ListingMediaKind" AS ENUM ('VIDEO', 'DOCUMENT');

CREATE TABLE "app"."listing_media" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "listing_id" UUID NOT NULL,
    "kind" "app"."ListingMediaKind" NOT NULL,
    "title" TEXT NOT NULL,
    "stored_id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_media_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "listing_media_listing_id_idx" ON "app"."listing_media"("listing_id");

ALTER TABLE "app"."listing_media" ADD CONSTRAINT "listing_media_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "app"."listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

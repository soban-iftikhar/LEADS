-- Buyer catalog (DR-50): precise property type and the facts the buyer site shows,
-- visit requests, seller-contact log and support requests from the contact page.

ALTER TABLE "app"."listings"
  ADD COLUMN "sub_type" TEXT,
  ADD COLUMN "year_built" INTEGER,
  ADD COLUMN "storeys" INTEGER,
  ADD COLUMN "floor" INTEGER,
  ADD COLUMN "total_floors" INTEGER,
  ADD COLUMN "furnishing" TEXT,
  ADD COLUMN "approved_by" TEXT,
  ADD COLUMN "possession" BOOLEAN,
  ADD COLUMN "installments" BOOLEAN,
  ADD COLUMN "is_corner" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "is_park_facing" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "is_boulevard" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "app"."listings"
  ADD CONSTRAINT "listings_sub_type_check" CHECK ("sub_type" IS NULL OR "sub_type" IN (
    'house','villa','apartment','upper-portion','lower-portion','penthouse','farm-house',
    'shop','office','warehouse','building',
    'residential-plot','commercial-plot','agricultural-land','plot-file')),
  ADD CONSTRAINT "listings_furnishing_check" CHECK ("furnishing" IS NULL OR "furnishing" IN ('FURNISHED','SEMI','UNFURNISHED')),
  ADD CONSTRAINT "listings_approved_by_check" CHECK ("approved_by" IS NULL OR "approved_by" IN ('CDA','RDA','NOC'));

-- existing listings keep their meaning: the legacy category maps to the closest type
UPDATE "app"."listings" SET "sub_type" = CASE "category"
  WHEN 'HOUSE' THEN 'house'
  WHEN 'FLAT' THEN 'apartment'
  WHEN 'PLOT' THEN 'residential-plot'
  WHEN 'COMMERCIAL' THEN 'shop'
  ELSE NULL END
WHERE "sub_type" IS NULL;

CREATE INDEX "listings_status_region_id_sub_type_idx" ON "app"."listings"("status", "region_id", "sub_type");

CREATE TABLE "app"."visit_requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "listing_id" UUID NOT NULL,
  "buyer_user_id" UUID NOT NULL,
  "day" DATE NOT NULL,
  "slot" TEXT NOT NULL,
  "note" TEXT,
  "status" TEXT NOT NULL DEFAULT 'REQUESTED',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "visit_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "visit_requests_status_check" CHECK ("status" IN ('REQUESTED','CONFIRMED','CANCELLED')),
  CONSTRAINT "visit_requests_slot_check" CHECK ("slot" ~ '^(1[0-8]):00$')
);
CREATE UNIQUE INDEX "visit_requests_listing_id_buyer_user_id_day_slot_key" ON "app"."visit_requests"("listing_id", "buyer_user_id", "day", "slot");
CREATE INDEX "visit_requests_buyer_user_id_created_at_idx" ON "app"."visit_requests"("buyer_user_id", "created_at");
ALTER TABLE "app"."visit_requests" ADD CONSTRAINT "visit_requests_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "app"."listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "app"."visit_requests" ADD CONSTRAINT "visit_requests_buyer_user_id_fkey" FOREIGN KEY ("buyer_user_id") REFERENCES "app"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "app"."buyer_contacts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "listing_id" UUID NOT NULL,
  "buyer_user_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "buyer_contacts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "buyer_contacts_kind_check" CHECK ("kind" IN ('NUMBER','WHATSAPP','EMAIL'))
);
CREATE INDEX "buyer_contacts_buyer_user_id_created_at_idx" ON "app"."buyer_contacts"("buyer_user_id", "created_at");
CREATE INDEX "buyer_contacts_listing_id_created_at_idx" ON "app"."buyer_contacts"("listing_id", "created_at");
ALTER TABLE "app"."buyer_contacts" ADD CONSTRAINT "buyer_contacts_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "app"."listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "app"."buyer_contacts" ADD CONSTRAINT "buyer_contacts_buyer_user_id_fkey" FOREIGN KEY ("buyer_user_id") REFERENCES "app"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "app"."support_requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "ref" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "phone_hash" TEXT NOT NULL,
  "phone_enc" TEXT NOT NULL,
  "email" TEXT,
  "topic" TEXT NOT NULL,
  "listing_ref" TEXT,
  "body" TEXT NOT NULL,
  "consent" BOOLEAN NOT NULL DEFAULT false,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "user_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closed_at" TIMESTAMPTZ(6),
  CONSTRAINT "support_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "support_requests_kind_check" CHECK ("kind" IN ('MESSAGE','COMPLAINT')),
  CONSTRAINT "support_requests_status_check" CHECK ("status" IN ('OPEN','CLOSED'))
);
CREATE UNIQUE INDEX "support_requests_ref_key" ON "app"."support_requests"("ref");
CREATE INDEX "support_requests_status_created_at_idx" ON "app"."support_requests"("status", "created_at");

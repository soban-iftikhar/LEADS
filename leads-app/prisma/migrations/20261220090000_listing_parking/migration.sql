-- Parking spaces of a house, flat or shop (DR-63): asked in the seller's form and the admin form.
ALTER TABLE "app"."listings" ADD COLUMN "parking_spaces" INTEGER;
ALTER TABLE "app"."listings" ADD CONSTRAINT "listings_parking_spaces_check" CHECK ("parking_spaces" BETWEEN 0 AND 50);

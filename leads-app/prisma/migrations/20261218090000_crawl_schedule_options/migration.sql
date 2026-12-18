-- DR-61: a schedule says what to crawl (city, property type, sale or rent, how many listings, how far
-- back), and every crawl keeps the options it ran with so the panel can show them.

ALTER TABLE "config"."crawl_schedules"
  ADD COLUMN "city" TEXT,
  ADD COLUMN "category" TEXT,
  ADD COLUMN "purpose" TEXT,
  ADD COLUMN "max_listings" INTEGER,
  ADD COLUMN "window_hours" INTEGER,
  ADD COLUMN "last_run_at" TIMESTAMPTZ(6);

ALTER TABLE "config"."crawl_schedules"
  ADD CONSTRAINT "crawl_schedules_purpose_check" CHECK ("purpose" IS NULL OR "purpose" IN ('sale', 'rent')),
  ADD CONSTRAINT "crawl_schedules_max_listings_check" CHECK ("max_listings" IS NULL OR "max_listings" BETWEEN 1 AND 5000),
  ADD CONSTRAINT "crawl_schedules_window_hours_check" CHECK ("window_hours" IS NULL OR "window_hours" > 0);

-- schedules made before this crawled every new ad of the last day, like the nightly run
UPDATE "config"."crawl_schedules" SET "window_hours" = 24;

ALTER TABLE "master"."crawl_runs" ADD COLUMN "options" JSONB;

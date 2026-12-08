-- Crawler schedules screen: when crawls run by themselves.

-- CreateTable
CREATE TABLE "config"."crawl_schedules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "portals" TEXT[],
    "target" TEXT NOT NULL,
    "repeat" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "next_run_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(6),

    CONSTRAINT "crawl_schedules_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "config"."crawl_schedules" ADD CONSTRAINT "crawl_schedules_repeat_check" CHECK ("repeat" IN ('EVERY_2H', 'EVERY_3H', 'EVERY_6H', 'DAILY_3AM'));

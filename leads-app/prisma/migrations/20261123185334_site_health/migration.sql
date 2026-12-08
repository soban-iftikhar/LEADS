-- Site health: web vitals from real visitors and grouped browser errors.

-- CreateTable
CREATE TABLE "ops"."web_vitals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "path" TEXT NOT NULL,
    "device" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "web_vitals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ops"."client_errors" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "fingerprint" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "where" TEXT NOT NULL,
    "stack" TEXT,
    "count" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "first_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_errors_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "web_vitals_name_device_created_at_idx" ON "ops"."web_vitals"("name", "device", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "client_errors_fingerprint_key" ON "ops"."client_errors"("fingerprint");

-- CreateIndex
CREATE INDEX "client_errors_status_last_seen_at_idx" ON "ops"."client_errors"("status", "last_seen_at");

ALTER TABLE "ops"."web_vitals" ADD CONSTRAINT "web_vitals_name_check" CHECK ("name" IN ('LCP', 'INP', 'CLS', 'FCP', 'TTFB'));
ALTER TABLE "ops"."client_errors" ADD CONSTRAINT "client_errors_status_check" CHECK ("status" IN ('OPEN', 'FIXED'));

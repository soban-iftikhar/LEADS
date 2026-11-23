-- API keys screen: third-party keys, stored encrypted, shown as last 4 only.

-- CreateTable
CREATE TABLE "config"."api_credentials" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "service" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "key_enc" TEXT,
    "last4" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NOT_SET',
    "changed_at" TIMESTAMPTZ(6),
    "last_tested_at" TIMESTAMPTZ(6),
    "archived_at" TIMESTAMPTZ(6),

    CONSTRAINT "api_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "api_credentials_service_key" ON "config"."api_credentials"("service");

ALTER TABLE "config"."api_credentials" ADD CONSTRAINT "api_credentials_status_check" CHECK ("status" IN ('CONNECTED', 'EXPIRED', 'NOT_SET'));

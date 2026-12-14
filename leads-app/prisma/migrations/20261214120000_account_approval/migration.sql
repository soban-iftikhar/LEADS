-- When staff approved an agent or agency account (DR-48). Empty = never approved, so disabling and
-- enabling a rejected account sends it back to the waiting list instead of letting it in.
ALTER TABLE "app"."users" ADD COLUMN "approved_at" TIMESTAMPTZ(6);

UPDATE "app"."users" SET "approved_at" = "created_at" WHERE "kind" IN ('AGENT', 'AGENCY') AND "status" <> 'PENDING_APPROVAL';

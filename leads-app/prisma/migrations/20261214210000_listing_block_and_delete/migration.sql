-- Staff can take a listing off the buyer site without deleting it (Active / Blocked in the panel).
ALTER TABLE "app"."listings" ADD COLUMN "blocked_at" TIMESTAMPTZ(6);

-- Leads, orders, payments and buyers get their own "delete" permission. Staff who could edit them
-- could also remove them before, so they keep that.
UPDATE "app"."user_permissions" p
SET "actions" = array_append(p."actions", 'delete')
FROM "app"."users" u
WHERE u."id" = p."user_id" AND u."kind" = 'STAFF'
  AND p."module" IN ('leads', 'packages', 'buyers')
  AND 'update' = ANY (p."actions") AND NOT 'delete' = ANY (p."actions");

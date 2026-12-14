-- How an account came to be: signed up on the website, or added by an admin in the panel.
CREATE TYPE "app"."UserSource" AS ENUM ('WEBSITE', 'ADMIN');
ALTER TABLE "app"."users" ADD COLUMN "source" "app"."UserSource" NOT NULL DEFAULT 'WEBSITE';

-- staff never sign up themselves; the rest are known from the activity log
UPDATE "app"."users" u
SET "source" = 'ADMIN'
WHERE u."kind" = 'STAFF'
   OR EXISTS (SELECT 1 FROM "ops"."audit_log" a WHERE a."action" = 'user.created' AND a."entity_id"::text = u."id"::text);

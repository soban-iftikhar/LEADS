-- Panel access (DR-47, DR-48): user kinds replace roles, permissions are per user, agencies get
-- office details, agents and agencies can wait for approval, and the super admin is a flag.

-- 1. user kind, from the old role
CREATE TYPE "app"."UserKind" AS ENUM ('BUYER', 'OWNER', 'AGENT', 'AGENCY', 'STAFF');
ALTER TABLE "app"."users" ADD COLUMN "kind" "app"."UserKind";
UPDATE "app"."users" SET "kind" = CASE "role"
  WHEN 'CUSTOMER_SELLER' THEN 'OWNER'
  WHEN 'CUSTOMER_AGENCY' THEN 'AGENCY'
  WHEN 'BUYER' THEN 'BUYER'
  WHEN 'ADMIN' THEN 'STAFF'
END::"app"."UserKind";
ALTER TABLE "app"."users" ALTER COLUMN "kind" SET NOT NULL;

ALTER TABLE "app"."users" ADD COLUMN "is_super_admin" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "app"."users" ADD COLUMN "perm_version" INTEGER NOT NULL DEFAULT 1;
-- existing super admins keep everything
UPDATE "app"."users" SET "is_super_admin" = true WHERE "role" = 'ADMIN' AND "admin_role" = 'SUPER_ADMIN';
ALTER TABLE "app"."users" ADD CONSTRAINT "users_super_admin_staff_check" CHECK (NOT "is_super_admin" OR "kind" = 'STAFF');

-- 2. approval state
ALTER TYPE "app"."UserStatus" ADD VALUE IF NOT EXISTS 'PENDING_APPROVAL' AFTER 'ACTIVE';

-- 3. per-user permissions
CREATE TABLE "app"."user_permissions" (
    "user_id" UUID NOT NULL,
    "module" TEXT NOT NULL,
    "actions" TEXT[] NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_permissions_pkey" PRIMARY KEY ("user_id","module"),
    CONSTRAINT "user_permissions_module_check" CHECK ("module" IN ('overview','market','properties','selection','listings','packages','leads','reports','prospects','campaigns','sendQueue','replies','buyers','website','users','settings','crawl','audit','notifications','profile')),
    CONSTRAINT "user_permissions_actions_check" CHECK ("actions" <@ ARRAY['view','viewAll','create','update','delete','approve','publish','run','send','export','managePermissions']::TEXT[])
);
ALTER TABLE "app"."user_permissions" ADD CONSTRAINT "user_permissions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- defaults by kind (mirrors defaultGrants in src/lib/access/modules.ts)
INSERT INTO "app"."user_permissions" ("user_id", "module", "actions")
SELECT u."id", d."module", d."actions"
FROM "app"."users" u
JOIN (VALUES
  ('overview', ARRAY['view']),
  ('listings', ARRAY['view','create','update']),
  ('packages', ARRAY['view','create']),
  ('leads', ARRAY['view','update','export']),
  ('reports', ARRAY['view','create']),
  ('notifications', ARRAY['view']),
  ('profile', ARRAY['view','update'])
) AS d("module", "actions") ON true
WHERE u."kind" IN ('OWNER', 'AGENT', 'AGENCY');

-- staff: every operational module; reviewers get listings + reads, operators get outreach + reads
INSERT INTO "app"."user_permissions" ("user_id", "module", "actions")
SELECT u."id", d."module", d."actions"
FROM "app"."users" u
JOIN (VALUES
  ('overview', ARRAY['view'], 'ALL'),
  ('market', ARRAY['view','export'], 'ALL'),
  ('properties', ARRAY['view','export'], 'OPERATOR'),
  ('selection', ARRAY['view','create','update','delete'], 'OPERATOR'),
  ('listings', ARRAY['view','viewAll','create','update','delete','approve','export'], 'REVIEWER'),
  ('packages', ARRAY['view','viewAll','create','update','export'], 'ADMIN'),
  ('leads', ARRAY['view','viewAll','update','export'], 'ALL'),
  ('reports', ARRAY['view','viewAll','create','approve'], 'REVIEWER'),
  ('prospects', ARRAY['view','create','update','delete','export'], 'OPERATOR'),
  ('campaigns', ARRAY['view','create','update','delete','run'], 'OPERATOR'),
  ('sendQueue', ARRAY['view','send'], 'OPERATOR'),
  ('replies', ARRAY['view','update'], 'OPERATOR'),
  ('buyers', ARRAY['view','update','export'], 'REVIEWER'),
  ('website', ARRAY['view','create','update','delete','publish'], 'ADMIN'),
  ('crawl', ARRAY['view','update','run'], 'OPERATOR'),
  ('notifications', ARRAY['view'], 'ALL'),
  ('profile', ARRAY['view','update'], 'ALL')
) AS d("module", "actions", "who") ON true
WHERE u."kind" = 'STAFF' AND NOT u."is_super_admin"
  AND (d."who" = 'ALL'
    OR (d."who" = 'REVIEWER' AND u."admin_role" = 'REVIEWER')
    OR (d."who" = 'OPERATOR' AND u."admin_role" = 'OPERATOR')
    OR (d."who" = 'ADMIN' AND u."admin_role" IS NULL));

-- 4. agency office details
ALTER TABLE "app"."customer_profiles" ADD COLUMN "office_address" TEXT,
ADD COLUMN "office_phone_enc" TEXT,
ADD COLUMN "office_hours" TEXT;

-- 5. the old role columns go, with the trigger that tied profile kind to role. A customer profile
-- now belongs only to an owner, agent or agency.
DROP TRIGGER IF EXISTS "customer_profiles_kind_matches_role" ON "app"."customer_profiles";
DROP TRIGGER IF EXISTS "users_role_matches_customer_kind" ON "app"."users";
DROP FUNCTION IF EXISTS "app"."check_customer_kind"();

CREATE FUNCTION "app"."check_customer_profile_kind"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE k "app"."UserKind";
BEGIN
  SELECT u."kind" INTO k FROM "app"."users" u WHERE u."id" = NEW."user_id";
  IF k IS NULL OR k IN ('OWNER', 'AGENT', 'AGENCY') THEN RETURN NULL; END IF;
  RAISE EXCEPTION 'a % account has no customer profile', k
    USING ERRCODE = 'check_violation', CONSTRAINT = 'customer_profile_kind';
END $$;

CREATE CONSTRAINT TRIGGER "customer_profiles_kind_check"
  AFTER INSERT OR UPDATE OF user_id ON "app"."customer_profiles"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION "app"."check_customer_profile_kind"();

ALTER TABLE "app"."users" DROP CONSTRAINT IF EXISTS "users_admin_role_check";
ALTER TABLE "app"."users" DROP COLUMN "admin_role";
ALTER TABLE "app"."users" DROP COLUMN "role";
DROP TYPE "app"."Role";
ALTER TABLE "app"."customer_profiles" DROP COLUMN "kind";
DROP TYPE "app"."CustomerKind";

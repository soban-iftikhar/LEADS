-- The blog is a module of its own (DR-65): its own switch in the permissions, apart from Website.
ALTER TABLE "app"."user_permissions" DROP CONSTRAINT "user_permissions_module_check";
ALTER TABLE "app"."user_permissions" ADD CONSTRAINT "user_permissions_module_check" CHECK ("module" IN ('overview','market','properties','selection','listings','packages','leads','reports','prospects','campaigns','sendQueue','replies','buyers','website','blog','users','settings','crawl','audit','notifications','profile'));

-- whoever works on the website today keeps the blog exactly as they had it
INSERT INTO "app"."user_permissions" ("user_id", "module", "actions", "updated_at")
SELECT "user_id", 'blog', "actions", now() FROM "app"."user_permissions" WHERE "module" = 'website'
ON CONFLICT ("user_id", "module") DO NOTHING;

-- adding, deleting and publishing were only ever about blogs
UPDATE "app"."user_permissions"
SET "actions" = ARRAY(SELECT a FROM unnest("actions") AS a WHERE a IN ('view', 'update')), "updated_at" = now()
WHERE "module" = 'website';

-- permissions are cached under this number, so the change shows on the next request
UPDATE "app"."users" SET "perm_version" = "perm_version" + 1
WHERE "id" IN (SELECT "user_id" FROM "app"."user_permissions" WHERE "module" = 'blog');

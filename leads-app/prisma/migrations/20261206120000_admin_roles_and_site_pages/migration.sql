-- Admin access rights (AdminRole) and editable website pages (SitePage).

-- CreateTable
CREATE TABLE "app"."admin_roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "description" TEXT,
    "system" BOOLEAN NOT NULL DEFAULT false,
    "permissions" TEXT[],
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(6),

    CONSTRAINT "admin_roles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admin_roles_name_key" ON "app"."admin_roles"("name");

-- AlterTable
ALTER TABLE "app"."users" ADD COLUMN "admin_role_id" UUID;

-- AddForeignKey
ALTER TABLE "app"."users" ADD CONSTRAINT "users_admin_role_id_fkey" FOREIGN KEY ("admin_role_id") REFERENCES "app"."admin_roles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "app"."site_pages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "published" BOOLEAN NOT NULL DEFAULT false,
    "show_in_footer" BOOLEAN NOT NULL DEFAULT false,
    "seo_title" TEXT,
    "seo_description" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(6),

    CONSTRAINT "site_pages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "site_pages_slug_key" ON "app"."site_pages"("slug");

-- CreateIndex
CREATE INDEX "site_pages_published_archived_at_idx" ON "app"."site_pages"("published", "archived_at");

-- Data: the system role, given to every existing admin so nobody is locked out by this change.
INSERT INTO "app"."admin_roles" ("name", "description", "system", "permissions")
VALUES ('Super Admin', 'Every screen and action. Cannot be edited or removed.', true, ARRAY[]::TEXT[]);
UPDATE "app"."users" SET "admin_role_id" = (SELECT "id" FROM "app"."admin_roles" WHERE "system" LIMIT 1)
WHERE "role" = 'ADMIN' AND "admin_role_id" IS NULL;

-- Starter pages, unpublished: an admin reviews the wording before they go live.
INSERT INTO "app"."site_pages" ("slug", "title", "body", "show_in_footer", "sort_order") VALUES
  ('about', 'About us', E'# About LEADS\n\nWrite who you are and why sellers can trust you.', true, 1),
  ('terms', 'Terms of service', E'# Terms of service\n\nAdd your terms here.', true, 2),
  ('privacy', 'Privacy policy', E'# Privacy policy\n\nAdd your privacy policy here.', true, 3);

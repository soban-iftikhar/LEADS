-- Team screen: what each admin is for. Existing admins become super admins.

-- AlterTable
ALTER TABLE "app"."users" ADD COLUMN     "admin_role" TEXT;

ALTER TABLE "app"."users" ADD CONSTRAINT "users_admin_role_check" CHECK ("admin_role" IS NULL OR ("role" = 'ADMIN' AND "admin_role" IN ('SUPER_ADMIN', 'REVIEWER', 'OPERATOR')));
UPDATE "app"."users" SET "admin_role" = 'SUPER_ADMIN' WHERE "role" = 'ADMIN';

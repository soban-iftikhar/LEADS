-- Templates screen: Meta's review state of each WhatsApp Cloud API template.

-- AlterTable
ALTER TABLE "config"."message_templates" ADD COLUMN     "meta_status" TEXT NOT NULL DEFAULT 'PENDING';

ALTER TABLE "config"."message_templates" ADD CONSTRAINT "message_templates_meta_status_check" CHECK ("meta_status" IN ('PENDING', 'APPROVED', 'REJECTED'));

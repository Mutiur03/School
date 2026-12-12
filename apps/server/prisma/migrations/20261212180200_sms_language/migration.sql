-- Automatic texts in English or Bangla; Bangla templates fall back to the built-in default when null.
-- AlterTable
ALTER TABLE "sms_settings" ADD COLUMN "language" VARCHAR(2) NOT NULL DEFAULT 'en',
ADD COLUMN "present_template_bn" TEXT,
ADD COLUMN "absent_template_bn" TEXT,
ADD COLUMN "run_awayed_template_bn" TEXT;

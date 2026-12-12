-- Notices redesign: a message (PDF becomes optional), an app-only audience (teachers and/or
-- classes), and the last guardian text sent about the notice. Scheduling reuses created_at.
-- AlterTable
ALTER TABLE "notices" ADD COLUMN     "body" TEXT,
ADD COLUMN     "for_classes" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "for_teachers" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "is_public" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "sms_classes" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "sms_failed" INTEGER,
ADD COLUMN     "sms_sections" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "sms_sent" INTEGER,
ADD COLUMN     "sms_sent_at" TIMESTAMP(3);


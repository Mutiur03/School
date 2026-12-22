-- Push notifications for results and absences: when it happened, and whether phones were told.
-- AlterTable
ALTER TABLE "exams" ADD COLUMN "published_at" TIMESTAMP(3),
ADD COLUMN "pushed_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "attendence" ADD COLUMN "absent_at" TIMESTAMP(3),
ADD COLUMN "pushed_at" TIMESTAMP(3);

-- Results that are already out must not be announced, also not when an admin hides and shows them
-- again. exams is under forced RLS, hence the super-admin flag.
SELECT set_config('app.is_super_admin', 'true', false);
UPDATE "exams" SET "pushed_at" = (now() AT TIME ZONE 'UTC') WHERE "visible";
SELECT set_config('app.is_super_admin', '', false);

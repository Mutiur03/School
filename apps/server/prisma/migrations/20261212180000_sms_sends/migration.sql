-- One row per send (an attendance run for a class, a message to classes, a test, a password
-- reset). Texts in sms_logs point at their send; counts are read from those rows.
-- CreateTable
CREATE TABLE "sms_sends" (
    "id" SERIAL NOT NULL,
    "school_id" INTEGER NOT NULL DEFAULT app.current_school_id(),
    "category" VARCHAR(30) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "message" TEXT,
    "attendance_date" VARCHAR(10),
    "sent_by_role" VARCHAR(20),
    "sent_by_id" INTEGER,
    "sent_by_name" VARCHAR(150),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sms_sends_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "sms_logs" ADD COLUMN "send_id" INTEGER;

-- CreateIndex
CREATE INDEX "sms_sends_school_id_created_at_idx" ON "sms_sends"("school_id", "created_at");

-- CreateIndex
CREATE INDEX "sms_sends_school_id_category_idx" ON "sms_sends"("school_id", "category");

-- CreateIndex
CREATE INDEX "sms_logs_send_id_idx" ON "sms_logs"("send_id");

-- AddForeignKey
ALTER TABLE "sms_sends" ADD CONSTRAINT "sms_sends_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_logs" ADD CONSTRAINT "sms_logs_send_id_fkey" FOREIGN KEY ("send_id") REFERENCES "sms_sends"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: group existing texts (not password reset codes, which stay ungrouped) into sends (per school, category and day; attendance per
-- class and section too), so the Sent list has history. sms_logs is under forced RLS, so the
-- backfill runs with the super-admin flag on, and sms_sends gets its RLS only afterwards.
SELECT set_config('app.is_super_admin', 'true', false);

CREATE TEMP TABLE "_sms_send_keys" AS
SELECT
    l."id" AS log_id,
    l."school_id",
    l."category",
    COALESCE(l."attendance_date", to_char(l."created_at" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD')) AS day,
    CASE WHEN l."category" = 'attendance' THEN e."class" END AS class,
    CASE WHEN l."category" = 'attendance' THEN e."section" END AS section,
    l."created_at"
FROM "sms_logs" l
LEFT JOIN LATERAL (
    SELECT se."class", se."section"
    FROM "student_enrollments" se
    WHERE se."student_id" = l."student_id"
    ORDER BY se."year" DESC
    LIMIT 1
) e ON TRUE
WHERE l."category" <> 'password_reset';

ALTER TABLE "_sms_send_keys" ADD COLUMN send_id INTEGER;

CREATE TEMP TABLE "_sms_send_groups" AS
SELECT
    nextval(pg_get_serial_sequence('sms_sends', 'id'))::INTEGER AS send_id,
    g.*
FROM (
    SELECT "school_id", "category", day, class, section, MIN("created_at") AS created_at
    FROM "_sms_send_keys"
    GROUP BY "school_id", "category", day, class, section
) g;

INSERT INTO "sms_sends" ("id", "school_id", "category", "title", "attendance_date", "sent_by_role", "created_at")
SELECT
    send_id,
    "school_id",
    "category",
    CASE "category"
        WHEN 'attendance' THEN 'Attendance' || COALESCE(', class ' || class::TEXT || COALESCE(' ' || section, ''), '')
        WHEN 'bulk' THEN 'Message to classes'
        WHEN 'test' THEN 'Test text'
        WHEN 'password_reset' THEN 'Password reset codes'
        ELSE 'Texts'
    END,
    CASE WHEN "category" = 'attendance' THEN day END,
    'system',
    created_at
FROM "_sms_send_groups";

UPDATE "sms_logs" l
SET "send_id" = g.send_id
FROM "_sms_send_keys" k
JOIN "_sms_send_groups" g
  ON g."school_id" = k."school_id"
 AND g."category" = k."category"
 AND g.day = k.day
 AND g.class IS NOT DISTINCT FROM k.class
 AND g.section IS NOT DISTINCT FROM k.section
WHERE l."id" = k.log_id;

DROP TABLE "_sms_send_keys";
DROP TABLE "_sms_send_groups";

SELECT set_config('app.is_super_admin', '', false);

ALTER TABLE public.sms_sends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_sends FORCE ROW LEVEL SECURITY;
CREATE TRIGGER trg_sms_sends_set_school_id
  BEFORE INSERT ON public.sms_sends
  FOR EACH ROW EXECUTE FUNCTION app.set_school_id_from_rls_context();
CREATE POLICY rls_sms_sends_select ON public.sms_sends
  FOR SELECT USING (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_sms_sends_insert ON public.sms_sends
  FOR INSERT WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_sms_sends_update ON public.sms_sends
  FOR UPDATE USING (app.is_super_admin() OR school_id = app.current_school_id())
  WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_sms_sends_delete ON public.sms_sends
  FOR DELETE USING (app.is_super_admin() OR school_id = app.current_school_id());

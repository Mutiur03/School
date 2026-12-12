-- Per-school class/section catalog, and section columns widened from one letter.

-- Section names may now be longer than one letter ('' = class has no sections).
ALTER TABLE "student_enrollments" ALTER COLUMN "section" SET DATA TYPE VARCHAR(20);
ALTER TABLE "student_enrollments" ALTER COLUMN "next_year_section" SET DATA TYPE VARCHAR(20);
ALTER TABLE "levels" ALTER COLUMN "section" SET DATA TYPE VARCHAR(20);
ALTER TABLE "fee_receipts" ALTER COLUMN "section" SET DATA TYPE VARCHAR(20);

-- CreateTable
CREATE TABLE "school_classes" (
    "id" SERIAL NOT NULL,
    "school_id" INTEGER NOT NULL DEFAULT app.current_school_id(),
    "class" INTEGER NOT NULL,
    "name" VARCHAR(30),
    "name_bn" VARCHAR(30),
    "sections" VARCHAR(20)[],

    CONSTRAINT "school_classes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "school_classes_school_id_class_key" ON "school_classes"("school_id", "class");

-- AddForeignKey
ALTER TABLE "school_classes" ADD CONSTRAINT "school_classes_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill (before RLS is enabled on the new table): every school gets the
-- classes it ran so far (6-10) plus any class it already has enrollments in.
-- Sections come from existing enrollments / class teachers, else A and B.
SELECT set_config('app.is_super_admin', 'on', false);

INSERT INTO "school_classes" ("school_id", "class", "sections")
SELECT s.id, c.cls,
  COALESCE(
    (SELECT array_agg(DISTINCT trim(x.sec) ORDER BY trim(x.sec))
       FROM (SELECT e.section AS sec FROM "student_enrollments" e WHERE e.school_id = s.id AND e.class = c.cls
             UNION SELECT l.section FROM "levels" l WHERE l.school_id = s.id AND l.class_name = c.cls) x
      WHERE trim(x.sec) <> ''),
    ARRAY['A', 'B']::VARCHAR(20)[])
FROM "School" s
CROSS JOIN LATERAL (
  SELECT generate_series(6, 10) AS cls
  UNION SELECT DISTINCT e.class FROM "student_enrollments" e WHERE e.school_id = s.id
) c;

SELECT set_config('app.is_super_admin', '', false);

ALTER TABLE public.school_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_classes FORCE ROW LEVEL SECURITY;
CREATE TRIGGER trg_school_classes_set_school_id
  BEFORE INSERT ON public.school_classes
  FOR EACH ROW EXECUTE FUNCTION app.set_school_id_from_rls_context();
CREATE POLICY rls_school_classes_select ON public.school_classes
  FOR SELECT USING (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_school_classes_insert ON public.school_classes
  FOR INSERT WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_school_classes_update ON public.school_classes
  FOR UPDATE USING (app.is_super_admin() OR school_id = app.current_school_id())
  WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_school_classes_delete ON public.school_classes
  FOR DELETE USING (app.is_super_admin() OR school_id = app.current_school_id());

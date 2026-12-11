-- Public applications for academic transcript / certificate (tenant RLS like certificates).
-- CreateTable
CREATE TABLE "certificate_applications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "school_id" INTEGER NOT NULL DEFAULT app.current_school_id(),
    "exam" VARCHAR(3) NOT NULL,
    "passing_year" INTEGER NOT NULL,
    "roll" VARCHAR(6) NOT NULL,
    "registration_no" VARCHAR(10) NOT NULL,
    "student_name_bn" VARCHAR(150) NOT NULL,
    "father_name_bn" VARCHAR(150) NOT NULL,
    "mother_name_bn" VARCHAR(150) NOT NULL,
    "gender" VARCHAR(6),
    "applicant_relation" VARCHAR(10) NOT NULL,
    "applicant_name_bn" VARCHAR(150),
    "address_district" VARCHAR(50) NOT NULL,
    "address_upazila" VARCHAR(50) NOT NULL,
    "address_post_office_bn" VARCHAR(100) NOT NULL,
    "address_village_road_bn" VARCHAR(200) NOT NULL,
    "mobile" VARCHAR(11) NOT NULL,
    "applicant_id_type" VARCHAR(9) NOT NULL,
    "applicant_id_no" VARCHAR(17) NOT NULL,
    "documents" TEXT[],
    "status" TEXT NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "certificate_applications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "certificate_applications_school_id_updated_at_idx" ON "certificate_applications"("school_id", "updated_at");

-- CreateIndex
CREATE INDEX "certificate_applications_school_id_status_idx" ON "certificate_applications"("school_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "certificate_applications_school_id_passing_year_mobile_exam_key" ON "certificate_applications"("school_id", "passing_year", "mobile", "exam", "applicant_id_no");

-- AddForeignKey
ALTER TABLE "certificate_applications" ADD CONSTRAINT "certificate_applications_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE public.certificate_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificate_applications FORCE ROW LEVEL SECURITY;
CREATE TRIGGER trg_certificate_applications_set_school_id
  BEFORE INSERT ON public.certificate_applications
  FOR EACH ROW EXECUTE FUNCTION app.set_school_id_from_rls_context();
CREATE POLICY rls_certificate_applications_select ON public.certificate_applications
  FOR SELECT USING (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_certificate_applications_insert ON public.certificate_applications
  FOR INSERT WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_certificate_applications_update ON public.certificate_applications
  FOR UPDATE USING (app.is_super_admin() OR school_id = app.current_school_id())
  WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_certificate_applications_delete ON public.certificate_applications
  FOR DELETE USING (app.is_super_admin() OR school_id = app.current_school_id());

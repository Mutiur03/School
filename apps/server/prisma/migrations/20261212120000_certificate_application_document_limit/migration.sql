-- One application per document per student (exam + year + roll), checked in the service;
-- the old (year, mobile, exam, applicant id) key no longer applies.
DROP INDEX "certificate_applications_school_id_passing_year_mobile_exam_key";

-- CreateIndex
CREATE INDEX "certificate_applications_school_id_exam_passing_year_roll_idx" ON "certificate_applications"("school_id", "exam", "passing_year", "roll");

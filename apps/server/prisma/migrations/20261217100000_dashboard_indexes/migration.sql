-- CreateIndex
CREATE INDEX "attendence_school_id_date_status_idx" ON "attendence"("school_id", "date", "status");

-- CreateIndex
CREATE INDEX "student_enrollments_school_id_year_idx" ON "student_enrollments"("school_id", "year");

-- CreateIndex
CREATE INDEX "gallery_school_id_status_idx" ON "gallery"("school_id", "status");

-- CreateIndex
CREATE INDEX "notices_school_id_created_at_idx" ON "notices"("school_id", "created_at");

-- CreateIndex
CREATE INDEX "teachers_school_id_available_idx" ON "teachers"("school_id", "available");

-- CreateIndex
CREATE INDEX "holidays_school_id_start_date_end_date_idx" ON "holidays"("school_id", "start_date", "end_date");

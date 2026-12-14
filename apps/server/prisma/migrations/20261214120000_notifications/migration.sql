-- In-app notifications for admins and teachers (bundle requests settled by the marksheet worker).
-- CreateTable
CREATE TABLE "notifications" (
    "id" SERIAL NOT NULL,
    "user_role" VARCHAR(16) NOT NULL,
    "user_id" INTEGER NOT NULL,
    "type" VARCHAR(32) NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'pending',
    "exam_id" INTEGER NOT NULL,
    "exam_name" VARCHAR(100) NOT NULL,
    "year" INTEGER NOT NULL,
    "class" INTEGER NOT NULL,
    "section" VARCHAR(20) NOT NULL DEFAULT 'ALL',
    "error" TEXT,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "school_id" INTEGER NOT NULL DEFAULT app.current_school_id(),

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notifications_school_id_user_role_user_id_read_at_idx" ON "notifications"("school_id", "user_role", "user_id", "read_at");

-- CreateIndex
CREATE INDEX "notifications_school_id_exam_id_class_section_status_idx" ON "notifications"("school_id", "exam_id", "class", "section", "status");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS, same shape as app_devices.
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications FORCE ROW LEVEL SECURITY;
CREATE TRIGGER trg_notifications_set_school_id
  BEFORE INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION app.set_school_id_from_rls_context();
CREATE POLICY rls_notifications_select ON public.notifications
  FOR SELECT USING (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_notifications_insert ON public.notifications
  FOR INSERT WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_notifications_update ON public.notifications
  FOR UPDATE USING (app.is_super_admin() OR school_id = app.current_school_id())
  WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_notifications_delete ON public.notifications
  FOR DELETE USING (app.is_super_admin() OR school_id = app.current_school_id());

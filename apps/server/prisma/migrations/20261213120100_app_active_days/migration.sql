-- One row per person per day (Asia/Dhaka) and client (native app or web) they used.
-- CreateTable
CREATE TABLE "app_active_days" (
    "day" DATE NOT NULL,
    "user_role" VARCHAR(16) NOT NULL,
    "user_id" INTEGER NOT NULL,
    "client" VARCHAR(8) NOT NULL,
    "school_id" INTEGER NOT NULL DEFAULT app.current_school_id(),

    CONSTRAINT "app_active_days_pkey" PRIMARY KEY ("day","user_role","user_id","client")
);

-- CreateIndex
CREATE INDEX "app_active_days_school_id_day_idx" ON "app_active_days"("school_id", "day");

-- AddForeignKey
ALTER TABLE "app_active_days" ADD CONSTRAINT "app_active_days_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE public.app_active_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_active_days FORCE ROW LEVEL SECURITY;
CREATE TRIGGER trg_app_active_days_set_school_id
  BEFORE INSERT ON public.app_active_days
  FOR EACH ROW EXECUTE FUNCTION app.set_school_id_from_rls_context();
CREATE POLICY rls_app_active_days_select ON public.app_active_days
  FOR SELECT USING (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_app_active_days_insert ON public.app_active_days
  FOR INSERT WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_app_active_days_update ON public.app_active_days
  FOR UPDATE USING (app.is_super_admin() OR school_id = app.current_school_id())
  WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_app_active_days_delete ON public.app_active_days
  FOR DELETE USING (app.is_super_admin() OR school_id = app.current_school_id());

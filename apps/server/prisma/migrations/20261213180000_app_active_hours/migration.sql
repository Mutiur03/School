-- One row per person per hour (Asia/Dhaka) and client they used: feeds the busy-hours grid.
-- CreateTable
CREATE TABLE "app_active_hours" (
    "day" DATE NOT NULL,
    "hour" SMALLINT NOT NULL,
    "user_role" VARCHAR(16) NOT NULL,
    "user_id" INTEGER NOT NULL,
    "client" VARCHAR(8) NOT NULL,
    "school_id" INTEGER NOT NULL DEFAULT app.current_school_id(),

    CONSTRAINT "app_active_hours_pkey" PRIMARY KEY ("day","hour","user_role","user_id","client")
);

-- CreateIndex
CREATE INDEX "app_active_hours_school_id_day_idx" ON "app_active_hours"("school_id", "day");

-- AddForeignKey
ALTER TABLE "app_active_hours" ADD CONSTRAINT "app_active_hours_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE public.app_active_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_active_hours FORCE ROW LEVEL SECURITY;
CREATE TRIGGER trg_app_active_hours_set_school_id
  BEFORE INSERT ON public.app_active_hours
  FOR EACH ROW EXECUTE FUNCTION app.set_school_id_from_rls_context();
CREATE POLICY rls_app_active_hours_select ON public.app_active_hours
  FOR SELECT USING (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_app_active_hours_insert ON public.app_active_hours
  FOR INSERT WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_app_active_hours_update ON public.app_active_hours
  FOR UPDATE USING (app.is_super_admin() OR school_id = app.current_school_id())
  WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_app_active_hours_delete ON public.app_active_hours
  FOR DELETE USING (app.is_super_admin() OR school_id = app.current_school_id());

-- Activity record: one row per save, delete, send and sign-in. Written by the server after the
-- action succeeded, read on the Activity page, removed after a year.
-- CreateTable
CREATE TABLE "activity_logs" (
    "id" SERIAL NOT NULL,
    "school_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "first_at" TIMESTAMP(3),
    "tries" INTEGER NOT NULL DEFAULT 1,
    "actor_role" VARCHAR(16) NOT NULL,
    "actor_id" INTEGER,
    "actor_name" VARCHAR(150),
    "area" VARCHAR(24) NOT NULL,
    "action" VARCHAR(16) NOT NULL,
    "title" VARCHAR(100) NOT NULL,
    "detail" VARCHAR(300),
    "changes" JSONB,
    "client" VARCHAR(8) NOT NULL,
    "device" JSONB,
    "location" VARCHAR(100),
    "ip" VARCHAR(45),

    CONSTRAINT "activity_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "activity_logs_school_id_created_at_idx" ON "activity_logs"("school_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "activity_logs_created_at_idx" ON "activity_logs"("created_at");

-- AddForeignKey
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- No set_school_id trigger: school_id is null for platform work that covers every school, and the
-- recorder always sets it. A school can add and read its own rows; only the server itself (super
-- admin context) can change or delete one.
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs FORCE ROW LEVEL SECURITY;
CREATE POLICY rls_activity_logs_select ON public.activity_logs
  FOR SELECT USING (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_activity_logs_insert ON public.activity_logs
  FOR INSERT WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_activity_logs_update ON public.activity_logs
  FOR UPDATE USING (app.is_super_admin()) WITH CHECK (app.is_super_admin());
CREATE POLICY rls_activity_logs_delete ON public.activity_logs
  FOR DELETE USING (app.is_super_admin());

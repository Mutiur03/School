-- Push notifications: the phones to send to, and which notices already went out.
-- CreateTable
CREATE TABLE "push_devices" (
    "id" SERIAL NOT NULL,
    "token" VARCHAR(512) NOT NULL,
    "user_role" VARCHAR(16) NOT NULL,
    "user_id" INTEGER NOT NULL,
    "family_id" UUID NOT NULL,
    "off_kinds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "school_id" INTEGER NOT NULL DEFAULT app.current_school_id(),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "push_devices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "push_devices_token_key" ON "push_devices"("token");

-- CreateIndex
CREATE UNIQUE INDEX "push_devices_family_id_key" ON "push_devices"("family_id");

-- CreateIndex
CREATE INDEX "push_devices_school_id_user_role_user_id_idx" ON "push_devices"("school_id", "user_role", "user_id");

-- AddForeignKey
ALTER TABLE "push_devices" ADD CONSTRAINT "push_devices_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS, same shape as app_devices.
ALTER TABLE public.push_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_devices FORCE ROW LEVEL SECURITY;
CREATE TRIGGER trg_push_devices_set_school_id
  BEFORE INSERT ON public.push_devices
  FOR EACH ROW EXECUTE FUNCTION app.set_school_id_from_rls_context();
CREATE POLICY rls_push_devices_select ON public.push_devices
  FOR SELECT USING (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_push_devices_insert ON public.push_devices
  FOR INSERT WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_push_devices_update ON public.push_devices
  FOR UPDATE USING (app.is_super_admin() OR school_id = app.current_school_id())
  WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_push_devices_delete ON public.push_devices
  FOR DELETE USING (app.is_super_admin() OR school_id = app.current_school_id());

-- AlterTable
ALTER TABLE "notices" ADD COLUMN "pushed_at" TIMESTAMP(3);

-- Notices that are already out must not be announced now. Scheduled ones stay null and go out at
-- their time. created_at is stored in UTC. notices is under forced RLS, hence the super-admin flag.
SELECT set_config('app.is_super_admin', 'true', false);
UPDATE "notices" SET "pushed_at" = "created_at" WHERE "created_at" <= (now() AT TIME ZONE 'UTC');
SELECT set_config('app.is_super_admin', '', false);

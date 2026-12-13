-- One row per app install and person, with the app build it runs. Kept after sign-out (unlike
-- auth_sessions), so the App usage page can count installs and versions over time.
-- CreateTable
CREATE TABLE "app_devices" (
    "id" SERIAL NOT NULL,
    "device_id" VARCHAR(64) NOT NULL,
    "user_role" VARCHAR(16) NOT NULL,
    "user_id" INTEGER NOT NULL,
    "school_id" INTEGER NOT NULL DEFAULT app.current_school_id(),
    "device" JSONB,
    "channel" VARCHAR(32),
    "runtime" VARCHAR(128),
    "update_id" VARCHAR(64),
    "first_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_devices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "app_devices_device_id_user_role_user_id_key" ON "app_devices"("device_id", "user_role", "user_id");

-- CreateIndex
CREATE INDEX "app_devices_school_id_idx" ON "app_devices"("school_id");

-- CreateIndex
CREATE INDEX "app_devices_first_seen_at_idx" ON "app_devices"("first_seen_at");

-- CreateIndex
CREATE INDEX "app_devices_channel_runtime_idx" ON "app_devices"("channel", "runtime");

-- AddForeignKey
ALTER TABLE "app_devices" ADD CONSTRAINT "app_devices_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Start from the phones that signed in to the app and still have a session row (no version yet:
-- older builds don't send it). auth_sessions is under forced RLS, so this runs with the
-- super-admin flag on, and app_devices gets its RLS only afterwards.
SELECT set_config('app.is_super_admin', 'true', false);

INSERT INTO "app_devices" ("device_id", "user_role", "user_id", "school_id", "device", "first_seen_at", "last_seen_at")
SELECT DISTINCT ON (s."device_id", s."user_role", s."user_id")
    s."device_id", s."user_role", s."user_id", s."school_id",
    s."device" - 'browser',
    MIN(s."created_at") OVER (PARTITION BY s."device_id", s."user_role", s."user_id"),
    MAX(s."last_used_at") OVER (PARTITION BY s."device_id", s."user_role", s."user_id")
FROM "auth_sessions" s
WHERE s."client" = 'native' AND s."device_id" IS NOT NULL AND s."school_id" IS NOT NULL
ORDER BY s."device_id", s."user_role", s."user_id", s."last_used_at" DESC;

SELECT set_config('app.is_super_admin', '', false);

ALTER TABLE public.app_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_devices FORCE ROW LEVEL SECURITY;
CREATE TRIGGER trg_app_devices_set_school_id
  BEFORE INSERT ON public.app_devices
  FOR EACH ROW EXECUTE FUNCTION app.set_school_id_from_rls_context();
CREATE POLICY rls_app_devices_select ON public.app_devices
  FOR SELECT USING (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_app_devices_insert ON public.app_devices
  FOR INSERT WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_app_devices_update ON public.app_devices
  FOR UPDATE USING (app.is_super_admin() OR school_id = app.current_school_id())
  WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_app_devices_delete ON public.app_devices
  FOR DELETE USING (app.is_super_admin() OR school_id = app.current_school_id());

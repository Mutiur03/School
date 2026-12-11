-- Per-session client info (device, IP, location). Plain ADD COLUMN: RLS policies, CHECK
-- constraint and triggers on auth_sessions are untouched.
ALTER TABLE "auth_sessions"
  ADD COLUMN "user_agent" VARCHAR(255),
  ADD COLUMN "ip" VARCHAR(45),
  ADD COLUMN "location" VARCHAR(100),
  ADD COLUMN "device" JSONB,
  ADD COLUMN "device_id" VARCHAR(64),
  ADD COLUMN "last_used_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "auth_sessions" SET "last_used_at" = "created_at";

CREATE INDEX "auth_sessions_user_role_user_id_device_id_idx" ON "auth_sessions"("user_role", "user_id", "device_id");

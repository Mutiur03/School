-- Sign-out-everywhere is now done by deleting the user's auth_sessions rows, and revoking deletes
-- rows instead of stamping revoked_at, so neither column is used any more.
-- Refresh tokens issued before sessions existed carried "version" and are no longer accepted:
-- those users sign in once more.

ALTER TABLE "admin" DROP COLUMN "tokenVersion";
ALTER TABLE "students" DROP COLUMN "tokenVersion";
ALTER TABLE "teachers" DROP COLUMN "tokenVersion";
ALTER TABLE "SuperAdmin" DROP COLUMN "tokenVersion";

ALTER TABLE "auth_sessions" DROP COLUMN "revoked_at";

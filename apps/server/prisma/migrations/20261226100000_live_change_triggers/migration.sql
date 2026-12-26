-- Live updates: every committed write to a school's data sends `<table>|<school_id>` on the
-- `live_changes` channel (no school id = a global table, every school). NOTIFY is transactional:
-- nothing is sent on rollback, and equal payloads of one transaction are sent once.
-- The API listens in src/modules/live/live-changes.service.ts.
--
-- A NEW TENANT TABLE needs one line in its own migration:
--   SELECT app.add_live_triggers('my_table');

CREATE SCHEMA IF NOT EXISTS app;

-- The school ids come from the changed rows, not from app.school_id: super-admin writes, cascades
-- and workers do not all set it. A row without a school (a super admin's activity) goes to everyone.
CREATE OR REPLACE FUNCTION app.notify_live_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('live_changes', TG_TABLE_NAME || '|' || coalesce(c.school_id::text, ''))
  FROM (SELECT DISTINCT school_id FROM changed) c;
  RETURN NULL;
END $$;

-- "School" is its own tenant.
CREATE OR REPLACE FUNCTION app.notify_live_change_school() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('live_changes', TG_TABLE_NAME || '|' || c.id) FROM changed c;
  RETURN NULL;
END $$;

-- Tables shared by every school.
CREATE OR REPLACE FUNCTION app.notify_live_change_global() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM changed) THEN
    PERFORM pg_notify('live_changes', TG_TABLE_NAME || '|');
  END IF;
  RETURN NULL;
END $$;

-- Transition tables allow one event per trigger, hence three triggers.
CREATE OR REPLACE FUNCTION app.add_live_triggers(
  target text,
  fn text DEFAULT 'notify_live_change'
) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('DROP TRIGGER IF EXISTS live_insert ON public.%I', target);
  EXECUTE format('DROP TRIGGER IF EXISTS live_update ON public.%I', target);
  EXECUTE format('DROP TRIGGER IF EXISTS live_delete ON public.%I', target);
  EXECUTE format(
    'CREATE TRIGGER live_insert AFTER INSERT ON public.%I REFERENCING NEW TABLE AS changed
       FOR EACH STATEMENT EXECUTE FUNCTION app.%I()', target, fn);
  EXECUTE format(
    'CREATE TRIGGER live_update AFTER UPDATE ON public.%I REFERENCING NEW TABLE AS changed
       FOR EACH STATEMENT EXECUTE FUNCTION app.%I()', target, fn);
  EXECUTE format(
    'CREATE TRIGGER live_delete AFTER DELETE ON public.%I REFERENCING OLD TABLE AS changed
       FOR EACH STATEMENT EXECUTE FUNCTION app.%I()', target, fn);
END $$;

-- Every table with a school_id, except bookkeeping written on nearly every request, and rows that
-- already have a live topic of their own (marksheet progress, notifications).
-- Keep this list equal to NOT_LIVE in src/modules/live/live-triggers.http.spec.ts.
DO $$
DECLARE
  t text;
BEGIN
  FOR t IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables b
      ON b.table_schema = c.table_schema AND b.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND c.column_name = 'school_id'
      AND b.table_type = 'BASE TABLE'
      AND c.table_name NOT IN (
        'auth_sessions', 'app_devices', 'app_active_hours', 'app_active_days',
        'marksheet_files', 'marksheet_bundles', 'marksheet_sessions', 'notifications'
      )
  LOOP
    PERFORM app.add_live_triggers(t);
  END LOOP;
END $$;

SELECT app.add_live_triggers('School', 'notify_live_change_school');
SELECT app.add_live_triggers('exam_types', 'notify_live_change_global');

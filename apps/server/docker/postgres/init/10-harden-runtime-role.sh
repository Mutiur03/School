#!/bin/sh
set -eu

APP_DB_ROLE="${APP_DB_ROLE:-school_app}"
APP_DB_PASSWORD="${APP_DB_PASSWORD:-postgres}"

# Bootstrap superuser cannot drop own SUPERUSER attribute. Create dedicated runtime role instead.
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v app_db_role="$APP_DB_ROLE" \
  -v app_db_password="$APP_DB_PASSWORD" <<'EOSQL'
SELECT set_config('init.app_role', :'app_db_role', false), set_config('init.app_password', :'app_db_password', false);

DO $$
DECLARE
  db_name TEXT := current_database();
  has_app_schema BOOLEAN;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_setting('init.app_role')) THEN
    EXECUTE format(
      'CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS',
      current_setting('init.app_role'),
      current_setting('init.app_password')
    );
  END IF;

  EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', db_name, current_setting('init.app_role'));
  EXECUTE format('GRANT USAGE ON SCHEMA public TO %I', current_setting('init.app_role'));

  SELECT EXISTS (
    SELECT 1
    FROM pg_namespace
    WHERE nspname = 'app'
  ) INTO has_app_schema;

  IF has_app_schema THEN
    EXECUTE format('GRANT USAGE ON SCHEMA app TO %I', current_setting('init.app_role'));
    EXECUTE format('GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO %I', current_setting('init.app_role'));
  END IF;

  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', current_setting('init.app_role'));
  EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', current_setting('init.app_role'));
END $$;
EOSQL
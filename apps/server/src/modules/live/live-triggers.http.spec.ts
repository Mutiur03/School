import { prisma } from '../../config/prisma.js';
import { runWithRlsContext } from '../../config/rlsContextStore.js';

/** Tables left out on purpose: see migration live_change_triggers. */
const NOT_LIVE = [
  'app_active_days',
  'app_active_hours',
  'app_devices',
  'auth_sessions',
  'marksheet_bundles',
  'marksheet_files',
  'marksheet_sessions',
  'notifications',
];

// Fails when a new tenant table has no live triggers: add `SELECT app.add_live_triggers('<table>');`
// to its migration, or list it above.
it('every tenant table announces its changes', async () => {
  const rows = await runWithRlsContext(
    { isSuperAdmin: true },
    async () =>
      await prisma.$queryRaw<{ table: string }[]>`
      SELECT c.relname AS table
      FROM pg_class c
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'school_id' AND NOT a.attisdropped
      WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
        AND (SELECT count(*) FROM pg_trigger t
             WHERE t.tgrelid = c.oid
               AND t.tgname IN ('live_insert', 'live_update', 'live_delete')) <> 3
      ORDER BY 1`,
  );
  expect(rows.map((r) => r.table).sort()).toEqual(NOT_LIVE);
});

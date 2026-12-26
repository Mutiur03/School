import type { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { tablesIn, trackReads } from './liveReads.js';
import { runWithRlsContext } from './rlsContextStore.js';

describe('tablesIn', () => {
  it('finds joined, nested and unquoted tables', () => {
    expect(
      tablesIn(
        'SELECT "public"."marks"."id" FROM "public"."marks" LEFT JOIN "public"."exams" AS "j1" ON true WHERE EXISTS (SELECT 1 FROM "public"."School")',
      ),
    ).toEqual(['marks', 'exams', 'School']);
    expect(tablesIn('  select * from attendence a join students s on true')).toEqual([
      'attendence',
      'students',
    ]);
  });
  it('ignores CTE names, EXTRACT and writes', () => {
    expect(
      tablesIn('WITH x AS (SELECT EXTRACT(dow FROM created_at) FROM notices) SELECT * FROM x'),
    ).toEqual(['notices']);
    expect(tablesIn('DELETE FROM levels WHERE id = 1')).toEqual([]);
    expect(tablesIn("SELECT set_config('a', 'b', true)")).toEqual([]);
  });
});

// Prisma runs the queries of concurrent requests in one tick, in the first one's async context.
it('credits each concurrent request with its own reads only', async () => {
  const empty = { columnNames: [], columnTypes: [], rows: [] };
  const queryable = {
    provider: 'postgres',
    adapterName: 'fake',
    queryRaw: async () => empty,
    executeRaw: async () => 0,
  };
  const factory = trackReads({
    provider: 'postgres',
    adapterName: 'fake',
    connect: async () => ({
      ...queryable,
      executeScript: async () => undefined,
      dispose: async () => undefined,
      startTransaction: async () => ({
        ...queryable,
        options: { usePhantomQuery: false },
        commit: async () => undefined,
        rollback: async () => undefined,
      }),
    }),
  } as unknown as PrismaPg);
  const prisma = new PrismaClient({ adapter: factory });
  const request = async (model: 'notices' | 'exams' | 'teachers') => {
    const reads = new Set<string>();
    await runWithRlsContext({ schoolId: 1, isSuperAdmin: false, reads }, () =>
      prisma.$transaction((tx) => (tx[model] as any).findUnique({ where: { id: 1 } })),
    );
    return [...reads];
  };
  for (let i = 0; i < 5; i++) {
    expect(await Promise.all([request('notices'), request('exams'), request('teachers')])).toEqual([
      ['notices'],
      ['exams'],
      ['teachers'],
    ]);
  }
});

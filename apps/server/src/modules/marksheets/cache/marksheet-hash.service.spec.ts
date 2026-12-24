import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (...args: any[]) => Promise<any>;

// No DB, no R2: fingerprints come from a fake Prisma.
jest.unstable_mockModule('@/config/r2.js', () => ({
  headObject: jest.fn<Fn>().mockResolvedValue(true),
  headObjectEtag: jest.fn<Fn>().mockResolvedValue('etag'),
  headObjectModified: jest.fn<Fn>().mockResolvedValue(new Date()),
}));
// rlsTransaction runs the callback on the fake db (no real transaction).
jest.unstable_mockModule('@/config/prisma.js', () => ({
  prisma: {},
  rlsTransaction: (fn: (tx: unknown) => Promise<unknown>) => fn(db),
}));
const { MarksheetHashService } = await import('./marksheet-hash.service.js');

const S = 7;
let db: any;
let service: InstanceType<typeof MarksheetHashService>;

beforeEach(() => {
  const fn = (v: unknown = null) => jest.fn<Fn>().mockResolvedValue(v);
  db = {
    student_enrollments: {
      findFirst: fn({ class: 6, section: 'A', roll: 1, fourth_subject_id: null, school_id: S }),
      findMany: fn([]),
    },
    exams: {
      findUnique: fn({ exam_name: 'HY', result_date: '2999-01-01', school_id: S, visible: true }),
    },
    marksheet_files: { findUnique: fn() },
    marksheet_bundles: { findUnique: fn() },
    marksheet_sessions: { findUnique: fn() },
    marks: {
      aggregate: fn({ _count: { _all: 3 }, _max: { updated_at: new Date('2026-01-01') } }),
    },
    exam_class_stats: { findFirst: fn() },
    head_msg: { findFirst: fn() },
    levels: { findMany: fn([]) },
    teachers: { findUnique: fn() },
    school: { findUnique: fn() },
    promotion_pass_rules: { findUnique: fn() },
  };
  service = new MarksheetHashService(db as unknown as PrismaClient);
});

describe('computeInputHash', () => {
  it('is stable for the same inputs and scopes every query to the school', async () => {
    const a = await service.computeInputHash(S, 100, 9, 2026);
    const b = await service.computeInputHash(S, 100, 9, 2026);
    expect(a).toBe(b);
    expect(db.exams.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 9, school_id: S } }),
    );
    expect(db.marks.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { school_id: S, exam_id: 9, enrollment: { student_id: 100, year: 2026 } },
      }),
    );
    expect(db.head_msg.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { school_id: S } }),
    );
  });

  it('changes when a mark changes', async () => {
    const before = await service.computeInputHash(S, 100, 9, 2026);
    db.marks.aggregate.mockResolvedValue({
      _count: { _all: 3 },
      _max: { updated_at: new Date('2026-02-01') },
    });
    expect(await service.computeInputHash(S, 100, 9, 2026)).not.toBe(before);
  });

  it('year-end sheet: changes when a generated result changes', async () => {
    db.exams.findUnique.mockResolvedValue({
      exam_name: 'Annual',
      result_date: '2999-01-01',
      school_id: S,
      visible: true,
      is_year_end: true,
    });
    const before = await service.computeInputHash(S, 100, 9, 2026);
    db.student_enrollments.findFirst.mockResolvedValue({
      class: 6,
      section: 'A',
      roll: 1,
      fourth_subject_id: null,
      status: 'Passed',
      result_held: false,
      result_manual: false,
      release_batch: 0,
      fail_count: 0,
      final_merit: 1,
      school_id: S,
    });
    expect(await service.computeInputHash(S, 100, 9, 2026)).not.toBe(before);
  });
});

describe('isSessionCacheFresh', () => {
  it('fresh only for a ready row whose hash matches', async () => {
    db.marksheet_sessions.findUnique.mockResolvedValue({
      status: 'ready',
      input_hash: 'h',
      r2_key: 'k',
    });
    expect(await service.isSessionCacheFresh(S, 2026, 0, 'h')).toEqual({ r2_key: 'k' });
    expect(await service.isSessionCacheFresh(S, 2026, 0, 'other')).toBeNull();
  });
});

describe('isBundleObjectCurrent', () => {
  const built = new Date('2026-11-16T11:04:57Z');
  const modifiedAt = async (d: Date | null) => {
    const r2 = await import('@/config/r2.js');
    (r2.headObjectModified as jest.Mock<Fn>).mockResolvedValueOnce(d);
  };

  it('is current when the file was written just before the row recorded the build', async () => {
    await modifiedAt(new Date(built.getTime() - 3_000));
    expect(await service.isBundleObjectCurrent({ r2_key: 'k', generated_at: built })).toBe(true);
  });

  it('is stale when the file predates the build the row claims (replaced or restored)', async () => {
    await modifiedAt(new Date('2026-11-15T05:48:42Z'));
    expect(await service.isBundleObjectCurrent({ r2_key: 'k', generated_at: built })).toBe(false);
  });

  it('is stale when the file is missing, and needs a key', async () => {
    await modifiedAt(null);
    expect(await service.isBundleObjectCurrent({ r2_key: 'k', generated_at: built })).toBe(false);
    expect(await service.isBundleObjectCurrent({ r2_key: null, generated_at: built })).toBe(false);
  });

  it('a row with no recorded build time only needs the file to exist', async () => {
    await modifiedAt(new Date('2020-01-01T00:00:00Z'));
    expect(await service.isBundleObjectCurrent({ r2_key: 'k', generated_at: null })).toBe(true);
  });

  it('a matching hash is not enough: isBundleCacheFresh rejects an outdated file', async () => {
    const hash = await service.computeBundleHash(S, 1, 6, 2026, 'ALL');
    const row = { status: 'ready', input_hash: hash, r2_key: 'k', generated_at: built };
    await modifiedAt(new Date(built.getTime() - 1_000));
    expect(await service.isBundleCacheFresh(S, 1, 6, 2026, 'ALL', row)).toBe(true);
    await modifiedAt(new Date('2026-11-15T05:48:42Z'));
    expect(await service.isBundleCacheFresh(S, 1, 6, 2026, 'ALL', row)).toBe(false);
  });
});

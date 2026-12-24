import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (...args: any[]) => Promise<any>;
process.env.MARKSHEET_SESSION_DEFER_MS = '1';

// No DB, no Redis, no R2, no pdfkit: collaborators are fakes passed to the constructor.
const r2 = {
  getFileBuffer: jest.fn<Fn>().mockResolvedValue(null),
  headObject: jest.fn<Fn>().mockResolvedValue(true),
  headObjectModified: jest.fn<Fn>().mockResolvedValue(new Date()),
  uploadToR2: jest.fn<Fn>().mockResolvedValue(undefined),
};
jest.unstable_mockModule('@/config/r2.js', () => r2);
jest.unstable_mockModule('@/config/prisma.js', () => ({ prisma: {}, rlsTransaction: jest.fn() }));
jest.unstable_mockModule('@/utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));
const ensureJobQueued = jest.fn<Fn>().mockResolvedValue(true);
const enqueueUserPriority = jest.fn<Fn>().mockResolvedValue(undefined);
const forceRequeue = jest.fn<Fn>().mockResolvedValue(undefined);
jest.unstable_mockModule('@/utils/queueHelpers.js', () => ({
  PRIORITY_BACKFILL: 2,
  PRIORITY_LAST: 3,
  PRIORITY_USER: 1,
  defaultJobOpts: (priority: number) => ({ priority }),
  enqueueUserPriority,
  ensureJobQueued,
  forceRequeue,
}));
jest.unstable_mockModule('../pdf/marksheet-renderer.js', () => ({ MarksheetRenderer: class {} }));
const mergeMarksheetPdfs = jest.fn<Fn>().mockResolvedValue(Buffer.from('%PDF'));
jest.unstable_mockModule('./marksheet-bundle-merge.js', () => ({ mergeMarksheetPdfs }));
jest.unstable_mockModule('../cache/marksheet-cache.service.js', () => ({
  MarksheetCacheService: class {},
}));
jest.unstable_mockModule('../cache/marksheet-hash.service.js', () => ({
  MarksheetHashService: class {},
}));
const yearEndOutClasses = jest.fn<Fn>().mockResolvedValue([]);
const generatedClasses = jest.fn<Fn>().mockResolvedValue([]);
const yearEndByClass = jest.fn<Fn>().mockResolvedValue(new Map());
const writeSessionResults = jest.fn<Fn>().mockResolvedValue({ changedClasses: [6] });
jest.unstable_mockModule('../../promotion/session-results.js', () => ({
  yearEndOutClasses,
  sheetMarksWhere: async (
    _p: unknown,
    school_id: number,
    exam_id: number,
    enrollment?: object,
  ) => ({
    school_id,
    exam_id,
    marks: { not: null },
    ...(enrollment && { enrollment }),
  }),
  generatedClasses,
  yearEndByClass,
  writeSessionResults,
}));
const { MarksheetJobsService } = await import('./marksheet-jobs.service.js');

const model = () => ({
  findFirst: jest.fn<Fn>().mockResolvedValue(null),
  findUnique: jest.fn<Fn>().mockResolvedValue(null),
  findMany: jest.fn<Fn>().mockResolvedValue([]),
  update: jest.fn<Fn>().mockResolvedValue({}),
  upsert: jest.fn<Fn>().mockResolvedValue({ attempts: 1 }),
  updateMany: jest.fn<Fn>().mockResolvedValue({ count: 1 }),
  createMany: jest.fn<Fn>().mockResolvedValue({ count: 0 }),
  delete: jest.fn<Fn>().mockResolvedValue({}),
  deleteMany: jest.fn<Fn>().mockResolvedValue({ count: 0 }),
});
const MODELS = [
  'exams',
  'marks',
  'marksheet_files',
  'marksheet_bundles',
  'marksheet_sessions',
  'student_enrollments',
  'teachers',
] as const;
let db: Record<(typeof MODELS)[number], ReturnType<typeof model>>;
let queue: { addBulk: jest.Mock<Fn>; getJob: jest.Mock<Fn> };
let hash: Record<string, jest.Mock<Fn>>;
let renderer: Record<string, jest.Mock<Fn>>;
let service: InstanceType<typeof MarksheetJobsService>;

const S = 7;
const studentJob = { studentId: 100, examId: 9, examName: 'HY', year: 2026, schoolId: S };
const fileWhere = { student_id_exam_id_school: { school_id: S, student_id: 100, exam_id: 9 } };

beforeEach(() => {
  jest.clearAllMocks();
  db = Object.fromEntries(MODELS.map((m) => [m, model()])) as typeof db;
  db.exams.findUnique.mockResolvedValue({ visible: true, result_date: null });
  queue = { addBulk: jest.fn<Fn>().mockResolvedValue([]), getJob: jest.fn<Fn>() };
  hash = {
    computeInputHash: jest.fn<Fn>().mockResolvedValue('h1'),
    computeBundleHash: jest.fn<Fn>().mockResolvedValue('b1'),
    isStudentCacheFresh: jest.fn<Fn>().mockResolvedValue(true),
    isBundleObjectCurrent: jest.fn<Fn>().mockResolvedValue(true),
    computeSessionYearHash: jest.fn<Fn>().mockResolvedValue('y1'),
  };
  renderer = {
    generateMarksheetPDF: jest.fn<Fn>().mockResolvedValue({
      buffer: Buffer.from('%PDF'),
      studentName: 'Rahim',
      usedHeadId: null,
      usedHeadRole: null,
      usedTeacherId: null,
      usedHeadName: null,
      usedHeadSignature: null,
      usedTeacherName: null,
      usedTeacherSignature: null,
      usedTeacherPhone: null,
    }),
  };
  service = new MarksheetJobsService(
    db as unknown as PrismaClient,
    queue as any,
    hash as any,
    { invalidate: jest.fn() } as any,
    renderer as any,
    {
      settleBundle: jest.fn(async () => undefined),
      settleSessionYear: jest.fn(async () => undefined),
      isSessionYearRequested: jest.fn(async () => false),
      requestBundle: jest.fn(),
      discardRequest: jest.fn(),
    } as any,
  );
});

describe('enqueueForExam', () => {
  it('resets/creates rows for students with marks and bulk-queues one job each', async () => {
    db.marks.findMany.mockResolvedValue([
      { enrollment: { student_id: 100, year: 2026 } },
      { enrollment: { student_id: 101, year: 2026 } },
    ]);
    await expect(service.enqueueForExam(S, 9, 'HY')).resolves.toEqual({ queued: 2 });
    expect(db.marks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { school_id: S, exam_id: 9, marks: { not: null } } }),
    );
    expect(db.marksheet_files.updateMany).toHaveBeenCalledWith({
      where: { school_id: S, exam_id: 9, student_id: { in: [100, 101] } },
      data: { status: 'pending', error: null, exam_name: 'HY' },
    });
    expect(queue.addBulk.mock.calls[0][0].map((j: any) => j.opts.jobId)).toEqual([
      `ms:${S}:9:100`,
      `ms:${S}:9:101`,
    ]);
  });

  it('nothing to queue without marks', async () => {
    await expect(service.enqueueForExam(S, 9, 'HY')).resolves.toEqual({ queued: 0 });
    expect(queue.addBulk).not.toHaveBeenCalled();
  });
});

describe('processJob: student', () => {
  it('bails when another worker owns the row', async () => {
    db.marksheet_files.updateMany.mockResolvedValue({ count: 0 });
    await service.processJob(studentJob);
    expect(db.marksheet_files.updateMany).toHaveBeenCalledWith({
      where: { school_id: S, student_id: 100, exam_id: 9, status: { in: ['pending', 'failed'] } },
      data: { status: 'generating', attempts: { increment: 1 } },
    });
    expect(renderer.generateMarksheetPDF).not.toHaveBeenCalled();
  });

  it('skips render when inputs are unchanged and the object exists', async () => {
    db.marksheet_files.findUnique
      .mockResolvedValueOnce({ input_hash: 'h1', r2_key: 'k' }) // claimed row
      .mockResolvedValueOnce({ status: 'generating' }); // stale check
    await service.processJob(studentJob);
    expect(renderer.generateMarksheetPDF).not.toHaveBeenCalled();
    expect(db.marksheet_files.update).toHaveBeenCalledWith({
      where: fileWhere,
      data: { status: 'ready', error: null },
    });
  });

  it('renders, uploads and marks ready on first render', async () => {
    db.marksheet_files.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ status: 'generating' });
    await service.processJob(studentJob);
    expect(renderer.generateMarksheetPDF).toHaveBeenCalledWith(
      S,
      100,
      2026,
      'HY',
      expect.objectContaining({ role: 'admin' }),
      undefined,
    );
    expect(r2.uploadToR2).toHaveBeenCalledWith(
      `${S}/marksheets/2026/9/100.pdf`,
      expect.any(Buffer),
    );
    expect(db.marksheet_files.update).toHaveBeenLastCalledWith({
      where: fileWhere,
      data: expect.objectContaining({ status: 'ready', input_hash: 'h1', student_name: 'Rahim' }),
    });
  });

  it('deletes the row (no retry) when the student has no marks', async () => {
    renderer.generateMarksheetPDF.mockRejectedValue(new Error('No marks found for this student'));
    await expect(service.processJob(studentJob)).resolves.toBeUndefined();
    expect(db.marksheet_files.delete).toHaveBeenCalledWith({ where: fileWhere });
  });

  it('marks failed and rethrows other errors so RabbitMQ retries', async () => {
    renderer.generateMarksheetPDF.mockRejectedValue(new Error('render crashed'));
    await expect(service.processJob(studentJob)).rejects.toThrow('render crashed');
    expect(db.marksheet_files.update).toHaveBeenCalledWith({
      where: fileWhere,
      data: { status: 'failed', error: 'render crashed' },
    });
  });
});

describe('processJob: bundle / session dispatch', () => {
  it('bundle with no members ends as skipped, not failed', async () => {
    await service.processJob({
      kind: 'bundle',
      examId: 9,
      examName: 'HY',
      year: 2026,
      class: 6,
      schoolId: S,
    });
    expect(db.marksheet_bundles.update).toHaveBeenCalledWith({
      where: {
        exam_id_class_section_school: { school_id: S, exam_id: 9, class: 6, section: 'ALL' },
      },
      data: { status: 'skipped', error: null },
    });
  });

  describe('session-year: the individual sheets first, then the final PDF', () => {
    const job = { kind: 'session-year' as const, year: 2026, schoolId: S };
    const ready = (student_id: number) => ({
      student_id,
      status: 'ready',
      input_hash: 'h',
      r2_key: `k${student_id}`,
    });
    // Class 6: students 61, 62 (Annual); class 10: 101 (Test).
    const useFiles = (files: object[]) => {
      yearEndByClass.mockResolvedValue(
        new Map([
          [10, { examId: 4, examName: 'Test' }],
          [6, { examId: 3, examName: 'Annual' }],
        ]),
      );
      db.exams.findUnique.mockResolvedValue({ is_year_end: true });
      db.student_enrollments.findMany.mockImplementation(async ({ where }) =>
        (where.class === 6 ? [61, 62] : [101]).map((id) => ({
          id,
          student_id: id,
          section: 'A',
        })),
      );
      db.marks.findMany.mockImplementation(async ({ where }) =>
        where.enrollment.id.in.map((enrollment_id: number) => ({ enrollment_id })),
      );
      db.marksheet_files.findMany.mockImplementation(async ({ where }) =>
        files.filter((f: any) => where.student_id.in.includes(f.student_id)),
      );
      r2.getFileBuffer.mockImplementation(async (key) => Buffer.from(key));
    };
    const queuedIds = () => ensureJobQueued.mock.calls.map(([, , id]) => id);
    const settle = () => new Promise((r) => setTimeout(r, 30));

    it('joins the ready sheets, class by class', async () => {
      useFiles([ready(61), ready(62), ready(101)]);
      await service.processJob(job);
      expect(mergeMarksheetPdfs).toHaveBeenCalledWith(
        ['k61', 'k62', 'k101'].map((k) => Buffer.from(k)),
      );
      expect(r2.uploadToR2).toHaveBeenCalledWith(
        `${S}/marksheets/2026/session/all.pdf`,
        expect.any(Buffer),
      );
    });

    it('missing sheets: queues them and itself again, without joining or a slow check', async () => {
      useFiles([ready(61), ready(101)]);
      await service.processJob(job);
      await settle();
      expect(mergeMarksheetPdfs).not.toHaveBeenCalled();
      expect(hash.isStudentCacheFresh).not.toHaveBeenCalled();
      expect(queuedIds()).toEqual([`ms:${S}:3:62`, `msy:${S}:2026`]);
      expect(db.marksheet_sessions.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: 'pending', error: null, attempts: { decrement: 1 } },
        }),
      );
    });

    it('an admin is waiting: the sheets go first too', async () => {
      useFiles([ready(61), ready(101)]);
      (service as any).notifications.isSessionYearRequested.mockResolvedValue(true);
      await service.processJob(job);
      expect(enqueueUserPriority.mock.calls.map(([, , id]) => id)).toEqual([`ms:${S}:3:62`]);
    });

    it('an outdated sheet is made again before joining', async () => {
      useFiles([ready(61), ready(62), ready(101)]);
      hash.isStudentCacheFresh.mockImplementation(async (_s, id) => id !== 101);
      await service.processJob(job);
      expect(mergeMarksheetPdfs).not.toHaveBeenCalled();
      expect(queuedIds()).toEqual([`ms:${S}:4:101`]);
    });

    it('a sheet that cannot be made: retried, then the PDF fails instead of waiting forever', async () => {
      useFiles([{ ...ready(61), status: 'failed', error: 'boom' }, ready(62), ready(101)]);
      await expect(service.processJob(job)).rejects.toThrow('could not be made: boom');
      expect(queuedIds()).toEqual([`ms:${S}:3:61`]);
      ensureJobQueued.mockClear();
      db.marksheet_sessions.upsert.mockResolvedValue({ attempts: 3 });
      await expect(service.processJob(job)).rejects.toThrow('could not be made: boom');
      expect(ensureJobQueued).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['last when nobody asked', false, 3],
    ['first when an admin is waiting', true, 1],
  ])('session-year changed while joining is queued again: %s', async (_, requested, priority) => {
    (service as any).mergeYearEndSheets = jest.fn<Fn>().mockResolvedValue(Buffer.from('%PDF'));
    (service as any).notifications.isSessionYearRequested.mockResolvedValue(requested);
    hash.computeSessionYearHash.mockResolvedValueOnce('before').mockResolvedValue('after');
    queue.getJob.mockResolvedValue(null);
    const job = { kind: 'session-year' as const, year: 2026, schoolId: S };
    await service.processJob(job);
    await new Promise((r) => setTimeout(r, 20));
    expect(ensureJobQueued).toHaveBeenCalledWith(queue, job, expect.any(String), priority);
    expect(r2.uploadToR2).not.toHaveBeenCalled();
  });

  it('session-year notifies when ready, and on failure only after the last attempt', async () => {
    const settle = (service as any).notifications.settleSessionYear;
    const job = { kind: 'session-year' as const, year: 2026, schoolId: S };
    const merge = jest.fn<Fn>().mockResolvedValue(Buffer.from('%PDF'));
    (service as any).mergeYearEndSheets = merge;
    await service.processJob(job);
    expect(settle).toHaveBeenCalledWith(S, 2026, { status: 'ready' });

    settle.mockClear();
    merge.mockRejectedValue(new Error('boom'));
    db.marksheet_sessions.update.mockResolvedValue({ attempts: 2 });
    await expect(service.processJob(job)).rejects.toThrow('boom');
    expect(settle).not.toHaveBeenCalled();
    db.marksheet_sessions.update.mockResolvedValue({ attempts: 3 });
    await expect(service.processJob(job)).rejects.toThrow('boom');
    expect(settle).toHaveBeenCalledWith(S, 2026, { status: 'failed', error: 'boom' });
  });

  it('ignores a per-student full-year job left in the queue by an older version', async () => {
    await service.processJob({ kind: 'session-student', studentId: 100, year: 2026 } as any);
    expect(renderer.generateMarksheetPDF).not.toHaveBeenCalled();
    expect(r2.uploadToR2).not.toHaveBeenCalled();
  });
});

describe('recover: exam sheets and class PDFs', () => {
  it('queues every waiting one again, of unpublished exams too, even if Redis still lists it', async () => {
    Object.assign(db, { school: { findMany: jest.fn<Fn>().mockResolvedValue([{ id: S }]) } });
    const row = { exam_id: 9, exam_name: 'Annual', year: 2026 };
    db.marksheet_files.findMany.mockResolvedValue([{ ...row, student_id: 100 }]);
    db.marksheet_bundles.findMany.mockResolvedValue([{ ...row, class: 8, section: 'B' }]);
    await service.recover();
    for (const model of [db.marksheet_files, db.marksheet_bundles]) {
      expect(model.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { school_id: S, status: 'pending' } }),
      );
    }
    expect(forceRequeue.mock.calls.map(([, , id, priority]) => [id, priority])).toEqual([
      [`ms:${S}:9:100`, 2],
      [`msb:${S}:9:8:B`, 2],
    ]);
  });
});

describe('recover: whole-school PDF', () => {
  const remove = jest.fn<Fn>();
  beforeEach(() => {
    Object.assign(db, { school: { findMany: jest.fn<Fn>().mockResolvedValue([{ id: S }]) } });
    db.marksheet_sessions.findMany.mockResolvedValue([{ year: 2026 }]);
    queue.getJob.mockResolvedValue({ remove });
  });

  it('deletes the per-student full-year rows of older versions', async () => {
    await service.recover();
    expect(db.marksheet_sessions.deleteMany).toHaveBeenCalledWith({
      where: { school_id: S, student_id: { not: 0 } },
    });
  });

  it.each([
    ['last, once a year-end exam is out', [10], false, 3],
    ['first, when an admin is waiting', [], true, 1],
  ])('queued again %s', async (_, out, requested, priority) => {
    yearEndOutClasses.mockResolvedValueOnce(out);
    (service as any).notifications.isSessionYearRequested.mockResolvedValue(requested);
    await service.recover();
    expect(forceRequeue.mock.calls).toEqual([
      [queue, { kind: 'session-year', year: 2026, schoolId: S }, `msy:${S}:2026`, priority],
    ]);
    expect(remove).not.toHaveBeenCalled();
  });

  it('dropped with its job when no year-end exam is out and nobody asked', async () => {
    await service.recover();
    expect(forceRequeue).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledTimes(1);
    expect(db.marksheet_sessions.deleteMany).toHaveBeenCalledWith({
      where: { school_id: S, year: 2026, status: 'pending' },
    });
  });
});

describe('statusCounts', () => {
  const groupBy = (rows: { status: string; n: number }[]) =>
    jest.fn<Fn>().mockResolvedValue(rows.map((r) => ({ status: r.status, _count: { _all: r.n } })));

  beforeEach(() => {
    db.exams.findUnique.mockResolvedValue({ visible: false });
    Object.assign(db.marksheet_files, {
      groupBy: groupBy([
        { status: 'ready', n: 3 },
        { status: 'pending', n: 2 },
      ]),
      deleteMany: jest.fn<Fn>().mockResolvedValue({ count: 0 }),
    });
    Object.assign(db.marksheet_bundles, { groupBy: groupBy([{ status: 'generating', n: 1 }]) });
  });

  it('unpublished with no recent activity reports zeros', async () => {
    const out = await service.statusCounts(S, 9);
    expect(out).toMatchObject({ total: 0, done: 0, bundles: { total: 0 } });
    expect(db.marksheet_files.findFirst).toHaveBeenCalledWith({
      where: {
        school_id: S,
        exam_id: 9,
        status: { in: ['pending', 'generating'] },
        updated_at: { gte: expect.any(Date) },
      },
      select: { id: true },
    });
  });

  it('unpublished with an on-demand job running reports real progress', async () => {
    db.marksheet_bundles.findFirst.mockResolvedValue({ id: 1 });
    const out = await service.statusCounts(S, 9);
    expect(out).toMatchObject({ total: 5, done: 3, pending: 2, bundles: { generating: 1 } });
  });
});

describe('processJob: session-results (automatic refresh, per class)', () => {
  const run = async (classes?: number[], rerender?: number[]) => {
    const cache = {
      invalidateForResults: jest.fn<Fn>().mockResolvedValue(undefined),
      queueSessionYear: jest.fn<Fn>().mockResolvedValue(undefined),
    };
    (service as any).cache = cache;
    await service.processJob({
      kind: 'session-results',
      schoolId: S,
      year: 2026,
      classes,
      rerender,
    });
    return cache;
  };
  // Class 10: Test exam (result date passed → locked); classes 6-9: Annual (still open).
  const yearEnd = new Map([
    [6, { locked: false }],
    [7, { locked: false }],
    [10, { locked: true }],
  ]);
  beforeEach(() => yearEndByClass.mockResolvedValue(yearEnd));

  it('nothing generated yet: no write', async () => {
    const cache = await run();
    expect(writeSessionResults).not.toHaveBeenCalled();
    expect(cache.invalidateForResults).not.toHaveBeenCalled();
  });

  it('refreshes only generated, unlocked classes (never starts class 7, skips locked 10)', async () => {
    generatedClasses.mockResolvedValueOnce([6, 10]);
    const cache = await run();
    expect(writeSessionResults).toHaveBeenCalledWith(S, 2026, { classes: [6] });
    expect(cache.invalidateForResults).toHaveBeenCalledWith(S, 2026, [6]);
    expect(cache.queueSessionYear).not.toHaveBeenCalled();
  });

  it('pass rule change: re-creates marksheets of its open, generated classes even if nobody flipped', async () => {
    generatedClasses.mockResolvedValueOnce([6, 10]);
    writeSessionResults.mockResolvedValueOnce({ changedClasses: [] });
    // 6 is open and generated; 7 was never generated; 10 is locked.
    const cache = await run(undefined, [6, 7, 10]);
    expect(cache.invalidateForResults).toHaveBeenCalledWith(S, 2026, [6]);
  });

  it('publish passes its classes: generated even before, even if locked', async () => {
    writeSessionResults.mockResolvedValueOnce({ changedClasses: [] });
    const cache = await run([10]);
    expect(writeSessionResults).toHaveBeenCalledWith(S, 2026, { classes: [10] });
    // No result changed: no sheet re-renders, but the whole-school PDF is due.
    expect(cache.invalidateForResults).toHaveBeenCalledWith(S, 2026, []);
    expect(cache.queueSessionYear).toHaveBeenCalledWith(S, 2026, [10]);
  });
});

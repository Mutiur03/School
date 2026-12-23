import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (...args: any[]) => Promise<any>;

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
const forceRequeue = jest.fn<Fn>().mockResolvedValue(undefined);
jest.unstable_mockModule('@/utils/queueHelpers.js', () => ({
  PRIORITY_BACKFILL: 2,
  PRIORITY_USER: 1,
  defaultJobOpts: (priority: number) => ({ priority }),
  enqueueUserPriority: jest.fn<Fn>().mockResolvedValue(undefined),
  ensureJobQueued: jest.fn<Fn>().mockResolvedValue(true),
  forceRequeue,
}));
jest.unstable_mockModule('../pdf/marksheet-renderer.js', () => ({ MarksheetRenderer: class {} }));
jest.unstable_mockModule('../cache/marksheet-cache.service.js', () => ({
  MarksheetCacheService: class {},
}));
jest.unstable_mockModule('../cache/marksheet-hash.service.js', () => ({
  MarksheetHashService: class {},
}));
const generatedClasses = jest.fn<Fn>().mockResolvedValue([]);
const yearEndByClass = jest.fn<Fn>().mockResolvedValue(new Map());
const writeSessionResults = jest.fn<Fn>().mockResolvedValue({ changedClasses: [6] });
jest.unstable_mockModule('../../promotion/session-results.js', () => ({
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
  upsert: jest.fn<Fn>().mockResolvedValue({}),
  updateMany: jest.fn<Fn>().mockResolvedValue({ count: 1 }),
  createMany: jest.fn<Fn>().mockResolvedValue({ count: 0 }),
  delete: jest.fn<Fn>().mockResolvedValue({}),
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
    isBundleObjectCurrent: jest.fn<Fn>().mockResolvedValue(true),
    computeSessionStudentHash: jest.fn<Fn>().mockResolvedValue('s1'),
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
    generateAllMarksheetsPDF: jest.fn<Fn>().mockResolvedValue(Buffer.from('%PDF')),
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

  it('session-year renders the all-students PDF under the year key', async () => {
    await service.processJob({ kind: 'session-year', year: 2026, schoolId: S });
    expect(renderer.generateAllMarksheetsPDF).toHaveBeenCalledWith(S, 2026, undefined);
    expect(r2.uploadToR2).toHaveBeenCalledWith(
      `${S}/marksheets/2026/session/all.pdf`,
      expect.any(Buffer),
    );
  });

  it('session-year notifies when ready, and on failure only after the last attempt', async () => {
    const settle = (service as any).notifications.settleSessionYear;
    const job = { kind: 'session-year' as const, year: 2026, schoolId: S };
    await service.processJob(job);
    expect(settle).toHaveBeenCalledWith(S, 2026, { status: 'ready' });

    settle.mockClear();
    renderer.generateAllMarksheetsPDF.mockRejectedValue(new Error('boom'));
    db.marksheet_sessions.update.mockResolvedValue({ attempts: 2 });
    await expect(service.processJob(job)).rejects.toThrow('boom');
    expect(settle).not.toHaveBeenCalled();
    db.marksheet_sessions.update.mockResolvedValue({ attempts: 3 });
    await expect(service.processJob(job)).rejects.toThrow('boom');
    expect(settle).toHaveBeenCalledWith(S, 2026, { status: 'failed', error: 'boom' });
  });

  it('session-student renders one student', async () => {
    await service.processJob({ kind: 'session-student', studentId: 100, year: 2026, schoolId: S });
    expect(renderer.generateAllMarksheetsPDF).toHaveBeenCalledWith(S, 2026, 100);
    expect(hash.computeSessionStudentHash).toHaveBeenCalledWith(S, 100, 2026);
  });
});

describe('full-year PDFs: no marks, startup recovery', () => {
  const job = { kind: 'session-student' as const, studentId: 100, year: 2026, schoolId: S };

  it('a student without marks ends as skipped, without a retry', async () => {
    renderer.generateAllMarksheetsPDF.mockRejectedValue(new Error('No marks found'));
    await service.processJob(job);
    expect(db.marksheet_sessions.update).toHaveBeenCalledWith({
      where: expect.anything(),
      data: { status: 'skipped', error: null },
    });
  });

  it('other errors still fail and retry', async () => {
    renderer.generateAllMarksheetsPDF.mockRejectedValue(new Error('boom'));
    await expect(service.processJob(job)).rejects.toThrow('boom');
  });

  it('recover: old no-marks failures become skipped, unfinished PDFs are queued again', async () => {
    Object.assign(db, { school: { findMany: jest.fn<Fn>().mockResolvedValue([{ id: S }]) } });
    db.marksheet_sessions.findMany.mockResolvedValue([
      { student_id: 0, year: 2026 },
      { student_id: 100, year: 2026 },
    ]);
    await service.recover();
    expect(db.marksheet_sessions.updateMany.mock.calls.map(([a]) => a)).toEqual([
      {
        where: {
          school_id: S,
          status: 'failed',
          student_id: { not: 0 },
          error: { contains: 'No marks found' },
        },
        data: { status: 'skipped', error: null },
      },
      {
        where: { school_id: S, status: { in: ['generating', 'failed'] } },
        data: { status: 'pending', error: null, attempts: 0 },
      },
    ]);
    expect(db.marksheet_sessions.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { school_id: S, status: 'pending' } }),
    );
    expect(forceRequeue.mock.calls.map(([, data]) => data)).toEqual([
      { kind: 'session-year', year: 2026, schoolId: S },
      { kind: 'session-student', studentId: 100, year: 2026, schoolId: S },
    ]);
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

describe('sessionProgressCounts', () => {
  it("tallies the year's full-year PDFs of this school", async () => {
    const groupBy = jest.fn<Fn>().mockResolvedValue([
      { status: 'ready', _count: { _all: 43 } },
      { status: 'generating', _count: { _all: 1 } },
      { status: 'pending', _count: { _all: 370 } },
    ]);
    Object.assign(db.marksheet_sessions, { groupBy });
    await expect(service.sessionProgressCounts(S, 2026)).resolves.toMatchObject({
      total: 414,
      done: 43,
      pending: 370,
    });
    expect(groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { school_id: S, year: 2026 } }),
    );
  });
});

describe('processJob: session-results (automatic refresh, per class)', () => {
  const run = async (classes?: number[], rerender?: number[]) => {
    const cache = { invalidateForResults: jest.fn<Fn>().mockResolvedValue(undefined) };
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
  });

  it('pass rule change: re-creates marksheets of its open, generated classes even if nobody flipped', async () => {
    generatedClasses.mockResolvedValueOnce([6, 10]);
    writeSessionResults.mockResolvedValueOnce({ changedClasses: [] });
    // 6 is open and generated; 7 was never generated; 10 is locked.
    const cache = await run(undefined, [6, 7, 10]);
    expect(cache.invalidateForResults).toHaveBeenCalledWith(S, 2026, [6]);
  });

  it('publish passes its classes: generated even before, even if locked', async () => {
    await run([10]);
    expect(writeSessionResults).toHaveBeenCalledWith(S, 2026, { classes: [10] });
  });
});

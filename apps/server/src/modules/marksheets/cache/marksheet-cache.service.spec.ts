import { jest } from '@jest/globals';
import {
  ForbiddenException,
  GatewayTimeoutException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (...args: any[]) => Promise<any>;

// No DB, no Redis, no R2: serve polls fast so the timeout path is quick.
process.env.MARKSHEET_SERVE_TIMEOUT_MS = '60';
process.env.MARKSHEET_SERVE_POLL_MS = '5';

const r2 = {
  getFileBuffer: jest.fn<Fn>().mockResolvedValue(Buffer.from('%PDF')),
  getDownloadUrl: jest.fn<Fn>().mockResolvedValue('https://cdn.test/key.pdf'),
  headObject: jest.fn<Fn>().mockResolvedValue(true),
  headObjectModified: jest.fn<Fn>().mockResolvedValue(new Date()),
};
jest.unstable_mockModule('@/config/r2.js', () => r2);
jest.unstable_mockModule('@/config/prisma.js', () => ({ prisma: {}, rlsTransaction: jest.fn() }));
jest.unstable_mockModule('@/utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));
const enqueueUserPriority = jest.fn<Fn>().mockResolvedValue(undefined);
jest.unstable_mockModule('@/utils/queueHelpers.js', () => ({
  PRIORITY_BACKFILL: 2,
  PRIORITY_LAST: 3,
  PRIORITY_USER: 1,
  defaultJobOpts: (priority: number) => ({ priority }),
  enqueueUserPriority,
  ensureJobQueued: jest.fn(),
}));
jest.unstable_mockModule('../pdf/marksheet-renderer.js', () => ({ MarksheetRenderer: class {} }));
jest.unstable_mockModule('./marksheet-hash.service.js', () => ({ MarksheetHashService: class {} }));
const { MarksheetCacheService } = await import('./marksheet-cache.service.js');

const model = () => ({
  findFirst: jest.fn<Fn>().mockResolvedValue(null),
  findUnique: jest.fn<Fn>().mockResolvedValue(null),
  findMany: jest.fn<Fn>().mockResolvedValue([]),
  upsert: jest.fn<Fn>().mockResolvedValue({}),
  updateMany: jest.fn<Fn>().mockResolvedValue({ count: 0 }),
  createMany: jest.fn<Fn>().mockResolvedValue({ count: 0 }),
  deleteMany: jest.fn<Fn>().mockResolvedValue({ count: 0 }),
  count: jest.fn<Fn>().mockResolvedValue(0),
});
const MODELS = [
  'exams',
  'marks',
  'marksheet_files',
  'marksheet_bundles',
  'marksheet_sessions',
  'student_enrollments',
  'levels',
  'head_msg',
] as const;
let db: Record<(typeof MODELS)[number], ReturnType<typeof model>>;
let queue: { addBulk: jest.Mock<Fn>; add: jest.Mock<Fn> };
let hash: Record<string, jest.Mock<Fn>>;
let renderer: { verifyMarksheetDownloadAccess: jest.Mock<Fn> };
let service: InstanceType<typeof MarksheetCacheService>;

const S = 7; // school id
const yearEndExam = (over: object = {}) => ({
  id: 3,
  exam_name: 'Annual',
  levels: [6],
  is_year_end: true,
  visible: false,
  result_date: '2999-01-01',
  exam_type: { sort_order: 2 },
  ...over,
});
const admin = { id: 1, role: 'admin' } as any;

beforeEach(() => {
  jest.clearAllMocks();
  db = Object.fromEntries(MODELS.map((m) => [m, model()])) as typeof db;
  queue = {
    addBulk: jest.fn<Fn>().mockResolvedValue([]),
    add: jest.fn<Fn>().mockResolvedValue({}),
  };
  hash = {
    isStudentCacheFresh: jest.fn<Fn>().mockResolvedValue(false),
    isBundleCacheFresh: jest.fn<Fn>().mockResolvedValue(false),
    isSessionCacheFresh: jest.fn<Fn>().mockResolvedValue(null),
    computeSessionYearHash: jest.fn<Fn>().mockResolvedValue('h1'),
  };
  renderer = { verifyMarksheetDownloadAccess: jest.fn<Fn>().mockResolvedValue(undefined) };
  service = new MarksheetCacheService(
    db as unknown as PrismaClient,
    queue as any,
    hash as any,
    renderer as any,
    {
      requestBundle: jest.fn(async () => ({ id: 1, created: true })),
      requestSessionYear: jest.fn(async () => ({ id: 5, created: true })),
      discardRequest: jest.fn(),
    } as any,
  );
});

describe('serve (per-student)', () => {
  beforeEach(() => db.exams.findFirst.mockResolvedValue({ id: 9 }));

  it('returns the cached PDF when fresh, without queueing', async () => {
    hash.isStudentCacheFresh.mockResolvedValue(true);
    db.marksheet_files.findUnique.mockResolvedValue({ r2_key: 'k', student_name: 'Rahim' });
    const out = await service.serve(S, 100, 2026, 'Half Yearly', admin);
    expect(out.studentName).toBe('Rahim');
    expect(renderer.verifyMarksheetDownloadAccess).toHaveBeenCalledWith(
      S,
      100,
      2026,
      'Half Yearly',
      admin,
    );
    expect(db.exams.findFirst).toHaveBeenCalledWith({
      where: { school_id: S, exam_name: 'Half Yearly', exam_year: 2026 },
      select: { id: true },
    });
    expect(enqueueUserPriority).not.toHaveBeenCalled();
  });

  it('500 when the exam does not exist', async () => {
    db.exams.findFirst.mockResolvedValue(null);
    await expect(service.serve(S, 100, 2026, 'X', admin)).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
  });

  it('queues at user priority and fails fast with 500 when the worker marks it failed', async () => {
    db.marksheet_files.findUnique.mockResolvedValue({ status: 'failed', error: 'boom' });
    await expect(service.serve(S, 100, 2026, 'Half Yearly', admin)).rejects.toMatchObject({
      message: 'boom',
    });
    expect(db.marksheet_files.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { student_id_exam_id_school: { school_id: S, student_id: 100, exam_id: 9 } },
      }),
    );
    expect(enqueueUserPriority).toHaveBeenCalledWith(
      queue,
      { studentId: 100, examId: 9, examName: 'Half Yearly', year: 2026, schoolId: S },
      `ms:${S}:9:100`,
    );
  });

  it('404 when the worker skipped it (no marks)', async () => {
    db.marksheet_files.findUnique.mockResolvedValue({ status: 'skipped' });
    await expect(service.serve(S, 100, 2026, 'Half Yearly', admin)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('504 when the worker never produces a fresh PDF', async () => {
    db.marksheet_files.findUnique.mockResolvedValue({ status: 'pending' });
    await expect(service.serve(S, 100, 2026, 'Half Yearly', admin)).rejects.toBeInstanceOf(
      GatewayTimeoutException,
    );
  });
});

describe('serveBundle', () => {
  beforeEach(() => db.exams.findFirst.mockResolvedValue({ id: 9 }));
  const teacher = (section: string) =>
    ({ id: 2, role: 'teacher', levels: [{ class_name: 6, section, year: 2026 }] }) as any;

  it('403 for a teacher not assigned to the class', async () => {
    await expect(
      service.serveBundle(S, 2026, 7, 'Half Yearly', teacher('A')),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('teacher scope defaults to their sections; fresh bundle → cache-busted url', async () => {
    hash.isBundleCacheFresh.mockResolvedValue(true);
    db.marksheet_bundles.findUnique.mockResolvedValue({
      r2_key: 'b.pdf',
      input_hash: 'abcdef0123456789zz',
    });
    const out = await service.serveBundle(S, 2026, 6, 'Half Yearly', teacher('A'));
    expect(out).toEqual({ url: 'https://cdn.test/key.pdf?v=abcdef0123456789' });
    expect(db.marksheet_bundles.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          exam_id_class_section_school: { school_id: S, exam_id: 9, class: 6, section: 'A' },
        },
      }),
    );
  });

  /** n students with marks in class 6 section A, none of them ready yet. */
  const pendingStudents = (n: number) => {
    const ids = Array.from({ length: n }, (_, i) => i + 1);
    db.student_enrollments.findMany.mockResolvedValue(
      ids.map((id) => ({ id, student_id: 100 + id })) as any,
    );
    db.marks.findMany.mockResolvedValue(ids.map((id) => ({ enrollment_id: id })) as any);
    db.marksheet_files.count.mockResolvedValue(0);
  };

  it('more than 3 students to render: queues, returns 202 data with a notification id, no wait', async () => {
    pendingStudents(4);
    const out = await service.serveBundle(S, 2026, 6, 'Half Yearly', teacher('A'));
    expect(out).toEqual({ queued: true, notificationId: 1 });
    expect(db.marksheet_bundles.upsert).toHaveBeenCalledTimes(1);
    expect((service as any).notifications.requestBundle).toHaveBeenCalledWith(
      S,
      teacher('A'),
      expect.objectContaining({ examId: 9, cls: 6, section: 'A', year: 2026 }),
    );
    expect((service as any).notifications.discardRequest).not.toHaveBeenCalled();
  });

  it('3 or fewer to render: waits briefly and returns the PDF; the request is discarded', async () => {
    pendingStudents(3);
    hash.isBundleCacheFresh.mockResolvedValueOnce(false).mockResolvedValue(true);
    db.marksheet_bundles.findUnique.mockResolvedValue({
      status: 'ready',
      error: null,
      r2_key: 'b.pdf',
      input_hash: 'abcdef0123456789zz',
    });
    const out = await service.serveBundle(S, 2026, 6, 'Half Yearly', teacher('A'));
    expect(out).toEqual({ url: 'https://cdn.test/key.pdf?v=abcdef0123456789' });
    expect((service as any).notifications.discardRequest).toHaveBeenCalledWith(1);
  });
});

describe('serveSession*', () => {
  it("a student's session marksheet is the sheet of their class's year-end exam", async () => {
    db.student_enrollments.findFirst.mockResolvedValue({ class: 6 });
    db.exams.findMany.mockResolvedValue([yearEndExam()]);
    const buffer = Buffer.from('%PDF');
    const serve = jest.spyOn(service, 'serve').mockResolvedValue({ buffer } as any);
    await expect(service.serveSessionStudent(S, 100, 2026, admin)).resolves.toEqual({ buffer });
    expect(db.student_enrollments.findFirst).toHaveBeenCalledWith({
      where: { school_id: S, student_id: 100, year: 2026 },
      select: { class: true },
    });
    expect(serve).toHaveBeenCalledWith(S, 100, 2026, 'Annual', admin);
  });

  it('404 when not enrolled that year, or the class has no year-end exam', async () => {
    db.exams.findMany.mockResolvedValue([yearEndExam()]);
    for (const enrollment of [null, { class: 9 }]) {
      db.student_enrollments.findFirst.mockResolvedValue(enrollment);
      await expect(service.serveSessionStudent(S, 100, 2026, admin)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    }
  });

  it('year PDF: the cached file when fresh, without queueing or notifying', async () => {
    hash.isSessionCacheFresh.mockResolvedValue({ r2_key: 'all.pdf' });
    await expect(service.serveSessionYear(S, 2026, admin)).resolves.toEqual({
      url: 'https://cdn.test/key.pdf?v=h1',
    });
    expect(enqueueUserPriority).not.toHaveBeenCalled();
    expect((service as any).notifications.requestSessionYear).not.toHaveBeenCalled();
  });

  it('year PDF: queued with a notification when stale, without waiting', async () => {
    db.marks.findFirst.mockResolvedValue({ id: 1 });
    await expect(service.serveSessionYear(S, 2026, admin)).resolves.toEqual({
      queued: true,
      notificationId: 5,
    });
    expect((service as any).notifications.requestSessionYear).toHaveBeenCalledWith(S, admin, 2026);
    expect(enqueueUserPriority).toHaveBeenCalledWith(
      queue,
      { kind: 'session-year', year: 2026, schoolId: S },
      `msy:${S}:2026`,
    );
  });

  it('year PDF: 404 at once when the year has no marks', async () => {
    await expect(service.serveSessionYear(S, 2026, admin)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(enqueueUserPriority).not.toHaveBeenCalled();
  });

  it('year PDF is admin only', async () => {
    await expect(
      service.serveSessionYear(S, 2026, { id: 3, role: 'teacher' } as any),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('invalidate', () => {
  it('no-op when no student has marks', async () => {
    db.exams.findUnique.mockResolvedValue({
      exam_name: 'HY',
      exam_year: 2026,
      result_date: null,
      visible: true,
    });
    await service.invalidate(S, [100], 9);
    expect(db.marks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ school_id: S, exam_id: 9 }) }),
    );
    expect(queue.addBulk).not.toHaveBeenCalled();
  });

  it('no-op for an unpublished exam', async () => {
    db.exams.findUnique.mockResolvedValue({
      exam_name: 'HY',
      exam_year: 2026,
      result_date: null,
      visible: false,
    });
    await service.invalidate(S, [100], 9);
    expect(db.marks.findMany).not.toHaveBeenCalled();
    expect(queue.addBulk).not.toHaveBeenCalled();
  });

  it('flags eligible rows pending, drops ineligible ones and queues student + bundle jobs, then the whole-school PDF', async () => {
    db.exams.findUnique.mockResolvedValue({
      exam_name: 'HY',
      exam_year: 2026,
      result_date: '2999-01-01',
      visible: true,
    });
    db.marks.findMany.mockResolvedValue([{ enrollment: { student_id: 100 } }]);
    db.exams.findMany.mockResolvedValue([yearEndExam({ visible: true })]);
    db.student_enrollments.findMany.mockResolvedValue([
      { student_id: 100, class: 6, section: 'A' },
    ]);
    db.marksheet_files.findMany.mockResolvedValue([{ student_id: 100 }]);

    await service.invalidate(S, [100, 101], 9);

    expect(db.exams.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 9, school_id: S } }),
    );
    expect(db.marksheet_files.deleteMany).toHaveBeenCalledWith({
      where: {
        school_id: S,
        exam_id: 9,
        student_id: { in: [101] },
        status: { in: ['skipped', 'pending', 'failed'] },
      },
    });
    expect(db.marksheet_files.updateMany).toHaveBeenCalledWith({
      where: { school_id: S, exam_id: 9, student_id: { in: [100] } },
      data: { status: 'pending', error: null },
    });
    const jobIds = queue.addBulk.mock.calls.flatMap(([jobs]) =>
      (jobs as any[]).map((j) => j.opts.jobId),
    );
    expect(jobIds).toEqual(
      expect.arrayContaining([`ms:${S}:9:100`, `msb:${S}:9:6:ALL`, `msb:${S}:9:6:A`]),
    );
    // One whole-school PDF, after every other job; no separate full-year PDF per student.
    expect(queue.add.mock.calls).toEqual([
      [
        { kind: 'session-year', year: 2026, schoolId: S },
        { jobId: `msy:${S}:2026`, priority: 3 },
      ],
    ]);
  });

  it('the whole-school PDF waits for the year-end exam; the exam sheet is still queued', async () => {
    db.exams.findUnique.mockResolvedValue({
      exam_name: 'HY',
      exam_year: 2026,
      result_date: '2999-01-01',
      visible: true,
    });
    db.exams.findMany.mockResolvedValue([yearEndExam()]);
    db.marks.findMany.mockResolvedValue([{ enrollment: { student_id: 100 } }]);
    db.student_enrollments.findMany.mockResolvedValue([
      { student_id: 100, class: 6, section: 'A' },
    ]);

    await service.invalidate(S, [100], 9);

    const jobIds = queue.addBulk.mock.calls.flatMap(([jobs]) =>
      (jobs as any[]).map((j) => j.opts.jobId),
    );
    expect(jobIds).toContain(`ms:${S}:9:100`);
    expect(queue.add).not.toHaveBeenCalled();
    expect(db.marksheet_sessions.upsert).not.toHaveBeenCalled();
  });

  it('school signature change skips frozen exams', async () => {
    db.exams.findMany.mockResolvedValue([{ id: 1, result_date: '2000-01-01' }]);
    await service.invalidateForSchoolSignatureChange(S);
    expect(db.marksheet_files.updateMany).not.toHaveBeenCalled();
    expect(queue.addBulk).not.toHaveBeenCalled();
  });
});

describe('results refresh', () => {
  it('scheduleResultsRefresh: delayed job, id shared within one debounce window', async () => {
    await service.scheduleResultsRefresh(S, 2026);
    await service.scheduleResultsRefresh(S, 2026);
    const [a, b] = queue.add.mock.calls;
    expect(a[0]).toEqual({ kind: 'session-results', schoolId: S, year: 2026 });
    expect(a[1]).toMatchObject({ delay: expect.any(Number) });
    expect(a[1].jobId).toMatch(/^session-results:7:2026:\d+$/);
    expect(b[1].jobId).toBe(a[1].jobId);
  });

  it('scheduleResultsRefresh(immediate): no delay, own job id (not merged into a debounced one)', async () => {
    await service.scheduleResultsRefresh(S, 2026);
    await service.scheduleResultsRefresh(S, 2026, undefined, { immediate: true, rerender: [8] });
    const [debounced, now] = queue.add.mock.calls;
    expect(now[0]).toMatchObject({ rerender: [8] });
    expect(now[1].delay).toBe(0);
    expect(now[1].jobId).toMatch(/^session-results:7:2026:now:\d+$/);
    expect(now[1].jobId).not.toBe(debounced[1].jobId);
  });

  it('invalidateForResults: nothing when no class changed or no year-end exam is live', async () => {
    await service.invalidateForResults(S, 2026, []);
    expect(db.exams.findMany).not.toHaveBeenCalled();
    db.exams.findMany.mockResolvedValue([{ id: 3, visible: false, result_date: null }]);
    await service.invalidateForResults(S, 2026, [6]);
    expect(queue.addBulk).not.toHaveBeenCalled();
  });

  it('invalidateForResults: re-renders the changed classes of every year-end exam that is out', async () => {
    db.exams.findMany.mockResolvedValue([
      yearEndExam(),
      yearEndExam({ id: 4, levels: [10], result_date: '2000-01-01' }),
    ]);
    const invalidateClasses = jest
      .spyOn(service as any, 'invalidateClasses')
      .mockResolvedValue(undefined);
    await service.invalidateForResults(S, 2026, [6, 10]);
    expect(invalidateClasses.mock.calls).toEqual([[S, 4, [6, 10], 2026]]);
  });

  it("queueSessionYear: only once one of the classes' own year-end exam is out", async () => {
    db.exams.findMany.mockResolvedValue([
      yearEndExam(),
      yearEndExam({ id: 4, levels: [10], result_date: '2000-01-01' }),
    ]);
    // Class 10's Test is out, class 6's Annual is not.
    await service.queueSessionYear(S, 2026, [6]);
    expect(queue.add).not.toHaveBeenCalled();
    expect(db.marksheet_sessions.upsert).not.toHaveBeenCalled();

    await service.queueSessionYear(S, 2026, [6, 10]);
    expect(queue.add).toHaveBeenCalledTimes(1);
    expect(db.marksheet_sessions.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: { school_id: S, year: 2026, student_id: 0, status: 'pending' },
      }),
    );
  });
});

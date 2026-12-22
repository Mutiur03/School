import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (...args: any[]) => Promise<any>;

// the real jobs service pulls in env/queue config; the DI token is all this spec needs
jest.unstable_mockModule('../marksheets/jobs/marksheet-jobs.service.js', () => ({
  MarksheetJobsService: class {},
}));
jest.unstable_mockModule('@/config/prisma.js', () => ({ prisma: {} }));
jest.unstable_mockModule('@/config/r2.js', () => ({ getUploadUrl: jest.fn() }));
jest.unstable_mockModule('@/utils/r2Key.util.js', () => ({ deleteFromR2IfPresent: jest.fn() }));
const { ExamService } = await import('./exam.service.js');

const make = () => {
  const db = {
    school_exam_types: { findFirst: jest.fn<Fn>() },
    exams: {
      findMany: jest.fn<Fn>(),
      findFirst: jest.fn<Fn>(),
      createMany: jest.fn<Fn>(),
      update: jest.fn<Fn>(),
      deleteMany: jest.fn<Fn>(),
    },
  };
  const jobs = { enqueueForExam: jest.fn<Fn>().mockResolvedValue({ queued: 3 }) };
  return { db, jobs, svc: new ExamService(db as unknown as PrismaClient, jobs as any) };
};

const input = {
  exam_type_id: 2,
  exam_year: 2026,
  levels: [6, 7],
  start_date: '2026-06-01',
  end_date: '2026-06-10',
  result_date: '2026-06-30',
};
const plainType = { exam_type: { id: 2, name: 'Half Yearly', is_year_end: false } };
const yearEndType = { exam_type: { id: 4, name: 'Annual', is_year_end: true } };

describe('ExamService', () => {
  it('findAll scopes by school', async () => {
    const { db, svc } = make();
    db.exams.findMany.mockResolvedValue([]);
    await svc.findAll(7);
    expect(db.exams.findMany).toHaveBeenCalledWith({ where: { school_id: 7 } });
  });

  it('create rejects an exam type not assigned to the school', async () => {
    const { db, svc } = make();
    db.school_exam_types.findFirst.mockResolvedValue(null);
    await expect(svc.create(7, [input])).rejects.toThrow('not assigned');
    expect(db.school_exam_types.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { school_id: 7, exam_type_id: 2 } }),
    );
    expect(db.exams.createMany).not.toHaveBeenCalled();
  });

  it('create rejects a duplicate type + year', async () => {
    const { db, svc } = make();
    db.school_exam_types.findFirst.mockResolvedValue(plainType);
    db.exams.findFirst.mockResolvedValue({ id: 1 });
    await expect(svc.create(7, [input])).rejects.toThrow('already exists');
    expect(db.exams.findFirst).toHaveBeenCalledWith({
      where: { school_id: 7, exam_type_id: 2, exam_year: 2026 },
    });
  });

  it('create rejects a year-end exam overlapping another year-end exam', async () => {
    const { db, svc } = make();
    db.school_exam_types.findFirst.mockResolvedValue(yearEndType);
    db.exams.findFirst.mockResolvedValue(null);
    db.exams.findMany.mockResolvedValueOnce([{ exam_name: 'Final', levels: [7] }]);
    await expect(svc.create(7, [input])).rejects.toThrow('Year-end exam "Final"');
    expect(db.exams.findMany).toHaveBeenCalledWith({
      where: { school_id: 7, exam_year: 2026, is_year_end: true },
      select: { exam_name: true, levels: true },
    });
  });

  it('create writes school_id and the type name, then reads the rows back', async () => {
    const { db, svc } = make();
    db.school_exam_types.findFirst.mockResolvedValue(plainType);
    db.exams.findFirst.mockResolvedValue(null);
    db.exams.findMany.mockResolvedValue([{ id: 9 }]);
    await expect(svc.create(7, [input])).resolves.toEqual([{ id: 9 }]);
    expect(db.exams.createMany).toHaveBeenCalledWith({
      data: [
        {
          school_id: 7,
          exam_type_id: 2,
          exam_name: 'Half Yearly',
          is_year_end: false,
          exam_year: 2026,
          levels: [6, 7],
          start_date: '2026-06-01',
          end_date: '2026-06-10',
          result_date: '2026-06-30',
          return_date: undefined,
        },
      ],
    });
    expect(db.exams.findMany).toHaveBeenCalledWith({
      where: { school_id: 7, exam_type_id: { in: [2] }, exam_year: { in: [2026] } },
    });
  });

  it('update 404s on a missing / foreign exam', async () => {
    const { db, svc } = make();
    db.exams.findFirst.mockResolvedValue(null);
    await expect(svc.update(7, 5, { levels: [6] })).rejects.toThrow('Exam not found');
    expect(db.exams.findFirst).toHaveBeenCalledWith({ where: { id: 5, school_id: 7 } });
  });

  it('update keeps missing fields and does not queue marksheets for an unpublished exam', async () => {
    const { db, jobs, svc } = make();
    db.exams.findFirst
      .mockResolvedValueOnce({
        id: 5,
        exam_type_id: 2,
        exam_year: 2026,
        levels: [6],
        visible: false,
      })
      .mockResolvedValueOnce(null);
    db.school_exam_types.findFirst.mockResolvedValue(plainType);
    db.exams.update.mockResolvedValue({ id: 5, visible: false });
    await svc.update(7, 5, { start_date: '2026-07-01' });
    expect(db.exams.update).toHaveBeenCalledWith({
      where: { id: 5, school_id: 7 },
      data: expect.objectContaining({
        exam_type_id: 2,
        exam_year: 2026,
        levels: [6],
        start_date: '2026-07-01',
      }),
    });
    expect(jobs.enqueueForExam).not.toHaveBeenCalled();
  });

  it('update re-queues marksheets for a published exam, swallowing queue failures', async () => {
    const { db, jobs, svc } = make();
    db.exams.findFirst
      .mockResolvedValueOnce({ id: 5, exam_type_id: 2, exam_year: 2026, levels: [6] })
      .mockResolvedValueOnce(null);
    db.school_exam_types.findFirst.mockResolvedValue(plainType);
    const row = { id: 5, school_id: 7, exam_name: 'Half Yearly', visible: true };
    db.exams.update.mockResolvedValue(row);
    jobs.enqueueForExam.mockRejectedValue(new Error('redis down'));
    await expect(svc.update(7, 5, {})).resolves.toBe(row);
    expect(jobs.enqueueForExam).toHaveBeenCalledWith(7, 5, 'Half Yearly');
  });

  it('setVisibility queues marksheets only when publishing', async () => {
    const { db, jobs, svc } = make();
    const row = { id: 5, school_id: 7, exam_name: 'Half Yearly' };
    db.exams.update.mockResolvedValue(row);
    await expect(svc.setVisibility(7, 5, true)).resolves.toEqual({ exam: row, queued: 3 });
    expect(db.exams.update).toHaveBeenCalledWith({
      where: { id: 5, school_id: 7 },
      data: { visible: true, published_at: expect.any(Date) },
    });
    jobs.enqueueForExam.mockClear();
    await expect(svc.setVisibility(7, 5, false)).resolves.toEqual({ exam: row, queued: 0 });
    expect(db.exams.update.mock.lastCall![0].data).toEqual({ visible: false, published_at: null });
    expect(jobs.enqueueForExam).not.toHaveBeenCalled();
  });

  it('setVisibility lets a missing exam (P2025) bubble up', async () => {
    const { db, svc } = make();
    db.exams.update.mockRejectedValue({ code: 'P2025' });
    await expect(svc.setVisibility(7, 5, true)).rejects.toMatchObject({ code: 'P2025' });
  });

  it('remove returns the deleted exam and scopes by school', async () => {
    const { db, svc } = make();
    db.exams.findFirst.mockResolvedValue({ id: 5 });
    await expect(svc.remove(7, 5)).resolves.toEqual({ id: 5 });
    expect(db.exams.deleteMany).toHaveBeenCalledWith({ where: { id: 5, school_id: 7 } });
    db.exams.findFirst.mockResolvedValue(null);
    await expect(svc.remove(7, 6)).rejects.toThrow('Exam not found');
  });

  it('saveRoutine rejects a key outside the tenant prefix', () => {
    const { db, svc } = make();
    expect(() => svc.saveRoutine(7, 5, '8/exam_routines/a.pdf')).toThrow('Invalid storage key');
    expect(db.exams.update).not.toHaveBeenCalled();
  });

  it('saveRoutine stores the key in all three columns', async () => {
    const { db, svc } = make();
    db.exams.update.mockResolvedValue({ id: 5 });
    await svc.saveRoutine(7, 5, '7/exam_routines/a.pdf');
    expect(db.exams.update).toHaveBeenCalledWith({
      where: { id: 5, school_id: 7 },
      data: {
        routine: '7/exam_routines/a.pdf',
        public_id: '7/exam_routines/a.pdf',
        download_url: '7/exam_routines/a.pdf',
      },
    });
  });

  it('removeRoutine requires an existing routine', async () => {
    const { db, svc } = make();
    db.exams.findFirst.mockResolvedValue(null);
    await expect(svc.removeRoutine(7, 5)).rejects.toThrow('Exam not found');
    db.exams.findFirst.mockResolvedValue({ id: 5, routine: null });
    await expect(svc.removeRoutine(7, 5)).rejects.toThrow('No routine PDF to remove');
    expect(db.exams.update).not.toHaveBeenCalled();
  });
});

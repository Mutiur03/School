import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (...args: any[]) => Promise<any>;
const fn = () => jest.fn<Fn>();

const db = {
  exam_types: {
    findMany: fn(),
    findFirst: fn(),
    create: fn(),
    update: fn(),
    delete: fn(),
    count: fn(),
  },
  school_exam_types: { findMany: fn(), deleteMany: fn(), createMany: fn() },
  school: { findFirst: fn() },
  exams: { findMany: fn(), count: fn(), updateMany: fn() },
};
const prisma = db as unknown as PrismaClient;

// rlsTransaction just hands the fake client to the callback.
jest.unstable_mockModule('@/config/prisma.js', () => ({
  prisma,
  rlsTransaction: (cb: (tx: unknown) => unknown) => cb(prisma),
}));
const { ExamTypeService } = await import('./exam-type.service.js');
const service = new ExamTypeService(prisma);

const input = (over = {}) => ({
  name: '  Midterm ',
  is_year_end: false,
  sort_order: 2,
  assign_to_new_schools: true,
  ...over,
});

afterEach(() => jest.resetAllMocks());

describe('findAssigned', () => {
  it('reads only this school and sorts by sort_order then name', async () => {
    db.school_exam_types.findMany.mockResolvedValue([
      { exam_type: { id: 1, name: 'B', sort_order: 1 } },
      { exam_type: { id: 2, name: 'A', sort_order: 1 } },
      { exam_type: { id: 3, name: 'Z', sort_order: 0 } },
    ]);
    const out = await service.findAssigned(7);
    expect(db.school_exam_types.findMany).toHaveBeenCalledWith({
      where: { school_id: 7 },
      include: { exam_type: true },
    });
    expect(out.map((t) => t.id)).toEqual([3, 2, 1]);
  });
});

describe('findAll', () => {
  it('flattens assignments and usage', async () => {
    db.exam_types.findMany.mockResolvedValue([
      {
        id: 1,
        name: 'Final',
        assignments: [{ school_id: 4 }],
        exams: [{ exam_year: 2026, exam_name: 'F', levels: [6], school: { id: 4, name: 'S' } }],
      },
    ]);
    expect(await service.findAll()).toEqual([
      {
        id: 1,
        name: 'Final',
        school_ids: [4],
        exam_count: 1,
        used_by: [{ school_id: 4, school_name: 'S', exam_year: 2026, exam_name: 'F', levels: [6] }],
      },
    ]);
  });
});

describe('create', () => {
  it('rejects a duplicate name with 400', async () => {
    db.exam_types.findFirst.mockResolvedValue({ id: 1 });
    await expect(service.create(input())).rejects.toMatchObject({ status: 400 });
    expect(db.exam_types.findFirst).toHaveBeenCalledWith({ where: { name: 'Midterm' } });
    expect(db.exam_types.create).not.toHaveBeenCalled();
  });

  it('creates with the trimmed name and replaces assignments when school_ids is given', async () => {
    db.exam_types.findFirst.mockResolvedValue(null);
    db.exam_types.create.mockResolvedValue({ id: 9 });
    await service.create(input({ school_ids: [3, 4] }));
    expect(db.exam_types.create).toHaveBeenCalledWith({
      data: { name: 'Midterm', is_year_end: false, sort_order: 2, assign_to_new_schools: true },
    });
    expect(db.school_exam_types.deleteMany).toHaveBeenCalledWith({ where: { exam_type_id: 9 } });
    expect(db.school_exam_types.createMany).toHaveBeenCalledWith({
      data: [
        { school_id: 3, exam_type_id: 9 },
        { school_id: 4, exam_type_id: 9 },
      ],
    });
  });

  it('leaves assignments alone without school_ids', async () => {
    db.exam_types.findFirst.mockResolvedValue(null);
    db.exam_types.create.mockResolvedValue({ id: 9 });
    await service.create(input());
    expect(db.school_exam_types.deleteMany).not.toHaveBeenCalled();
  });
});

describe('update', () => {
  it('404 for an unknown id', async () => {
    db.exam_types.findFirst.mockResolvedValue(null);
    await expect(service.update(5, input())).rejects.toMatchObject({ status: 404 });
  });

  it('400 when another type has the name', async () => {
    db.exam_types.findFirst.mockResolvedValueOnce({ id: 5 }).mockResolvedValueOnce({ id: 6 });
    await expect(service.update(5, input())).rejects.toMatchObject({ status: 400 });
    expect(db.exam_types.findFirst).toHaveBeenLastCalledWith({
      where: { name: 'Midterm', id: { not: 5 } },
    });
  });

  it('cascades the year-end flag to open exams and reports the counts', async () => {
    db.exam_types.findFirst.mockResolvedValueOnce({ id: 5 }).mockResolvedValueOnce(null);
    db.exam_types.update.mockResolvedValue({ id: 5 });
    db.exams.findMany
      .mockResolvedValueOnce([
        {
          id: 1,
          school_id: 3,
          exam_year: 2999,
          levels: [6],
          result_date: null,
          is_year_end: false,
        },
        {
          id: 2,
          school_id: 3,
          exam_year: 2999,
          levels: [7],
          result_date: '2000-01-01',
          is_year_end: false,
        },
      ])
      .mockResolvedValueOnce([]);
    const out = await service.update(5, input({ is_year_end: true }));
    expect(db.exams.findMany).toHaveBeenNthCalledWith(2, {
      where: { is_year_end: true, exam_type_id: { not: 5 } },
      select: { school_id: true, exam_year: true, exam_name: true, levels: true },
    });
    expect(db.exams.updateMany).toHaveBeenCalledWith({
      where: { id: { in: [1] } },
      data: { is_year_end: true },
    });
    expect(out.cascade).toEqual({ updated: 1, skipped_frozen: 1, skipped_overlap: 0 });
  });
});

describe('remove', () => {
  it('404 for an unknown id', async () => {
    db.exam_types.findFirst.mockResolvedValue(null);
    await expect(service.remove(5)).rejects.toMatchObject({ status: 404 });
  });

  it('refuses while exams use it', async () => {
    db.exam_types.findFirst.mockResolvedValue({ id: 5, name: 'Final' });
    db.exams.count.mockResolvedValue(2);
    await expect(service.remove(5)).rejects.toMatchObject({
      status: 400,
      message: 'Cannot delete "Final": 2 existing exams still use it',
    });
    expect(db.exam_types.delete).not.toHaveBeenCalled();
  });

  it('deletes an unused type and returns it', async () => {
    db.exam_types.findFirst.mockResolvedValue({ id: 5, name: 'Final' });
    db.exams.count.mockResolvedValue(0);
    expect(await service.remove(5)).toEqual({ id: 5, name: 'Final' });
    expect(db.exam_types.delete).toHaveBeenCalledWith({ where: { id: 5 } });
  });
});

describe('setSchoolTypes', () => {
  it('404 for an unknown school', async () => {
    db.school.findFirst.mockResolvedValue(null);
    await expect(service.setSchoolTypes(3, [1])).rejects.toMatchObject({ status: 404 });
  });

  it('400 when an id is not a type', async () => {
    db.school.findFirst.mockResolvedValue({ id: 3 });
    db.exam_types.count.mockResolvedValue(1);
    await expect(service.setSchoolTypes(3, [1, 2])).rejects.toMatchObject({ status: 400 });
    expect(db.school_exam_types.deleteMany).not.toHaveBeenCalled();
  });

  it('replaces the school set with the de-duplicated ids', async () => {
    db.school.findFirst.mockResolvedValue({ id: 3 });
    db.exam_types.count.mockResolvedValue(2);
    expect(await service.setSchoolTypes(3, [1, 2, 2])).toEqual({
      school_id: 3,
      exam_type_ids: [1, 2],
    });
    expect(db.exam_types.count).toHaveBeenCalledWith({ where: { id: { in: [1, 2] } } });
    expect(db.school_exam_types.deleteMany).toHaveBeenCalledWith({ where: { school_id: 3 } });
    expect(db.school_exam_types.createMany).toHaveBeenCalledWith({
      data: [
        { school_id: 3, exam_type_id: 1 },
        { school_id: 3, exam_type_id: 2 },
      ],
    });
  });

  it('an empty list just clears the school', async () => {
    db.school.findFirst.mockResolvedValue({ id: 3 });
    await service.setSchoolTypes(3, []);
    expect(db.school_exam_types.deleteMany).toHaveBeenCalledWith({ where: { school_id: 3 } });
    expect(db.school_exam_types.createMany).not.toHaveBeenCalled();
  });
});

import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';

jest.unstable_mockModule('@/config/prisma.js', () => ({ prisma: {}, rlsTransaction: jest.fn() }));
const { sheetMarksWhere } = await import('./session-results.js');

const S = 7;
const exam = (id: number, levels: number[], sort_order: number, is_year_end = false) => ({
  id,
  levels,
  is_year_end,
  exam_year: 2026,
  exam_type: { sort_order },
});
const EXAMS = [
  exam(4, [6, 7, 8, 9], 1),
  exam(5, [10], 1),
  exam(6, [6, 7, 8, 9], 2, true),
  exam(7, [10], 2, true),
];
const prisma = {
  exams: {
    findUnique: async ({ where }: any) => EXAMS.find((e) => e.id === where.id) ?? null,
    findMany: async () => EXAMS,
  },
} as unknown as PrismaClient;

describe('sheetMarksWhere: who gets a marksheet of an exam', () => {
  it('ordinary exam: marks in that exam', async () => {
    await expect(sheetMarksWhere(prisma, S, 4, { year: 2026 })).resolves.toEqual({
      school_id: S,
      exam_id: 4,
      marks: { not: null },
      enrollment: { year: 2026 },
    });
  });

  it("year-end exam: marks in it or in its classes' previous exam; not students who left", async () => {
    const mine = { class: { in: [6] } };
    await expect(sheetMarksWhere(prisma, S, 6, mine)).resolves.toEqual({
      school_id: S,
      exam_id: { in: [6, 4] },
      marks: { not: null },
      enrollment: {
        AND: [{ class: { in: [6, 7, 8, 9] }, student: { available: true } }, mine],
      },
    });
  });
});

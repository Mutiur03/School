import { jest } from '@jest/globals';

type Fn = (...args: any[]) => Promise<any>;

// No DB: the three services it composes are fakes.
jest.unstable_mockModule('./exam.service.js', () => ({ ExamService: class {} }));
jest.unstable_mockModule('../marksheets/pdf/class-summary.service.js', () => ({
  ClassSummaryService: class {},
}));
jest.unstable_mockModule('../exam-result-files/exam-result-files.service.js', () => ({
  ExamResultFilesService: class {},
}));
const { ExamOverviewService } = await import('./exam-overview.service.js');

const exam = (id: number, exam_year: number, start_date: string) => ({
  id,
  exam_year,
  start_date,
  exam_name: `Exam ${id}`,
});

const make = (all: ReturnType<typeof exam>[]) => {
  const exams = { findAll: jest.fn<Fn>().mockResolvedValue(all) };
  const summary = { examProgress: jest.fn<Fn>().mockResolvedValue([{ examId: 1 }]) };
  const files = { findAll: jest.fn<Fn>().mockResolvedValue([{ exam_id: 1, class: 6 }]) };
  return {
    exams,
    summary,
    files,
    svc: new ExamOverviewService(exams as any, summary as any, files as any),
  };
};

describe('ExamOverviewService', () => {
  it('lists every exam, but progress only for started exams of the year and files for all of them', async () => {
    const all = [
      exam(1, 2026, '2026-06-28'), // started
      exam(2, 2026, '2026-12-30'), // upcoming
      exam(3, 2025, '2025-06-28'), // other year
    ];
    const { svc, summary, files } = make(all);
    await expect(svc.get(7, 2026, '2026-12-17')).resolves.toEqual({
      exams: all,
      progress: [{ examId: 1 }],
      resultFiles: [{ exam_id: 1, class: 6 }],
    });
    expect(summary.examProgress).toHaveBeenCalledWith(7, [1]);
    expect(files.findAll).toHaveBeenCalledWith(7, [1, 2]);
  });

  it('asks for nothing when the year has no exams, or none has started', async () => {
    const none = make([exam(3, 2025, '2025-06-28')]);
    await expect(none.svc.get(7, 2026, '2026-12-17')).resolves.toEqual({
      exams: [exam(3, 2025, '2025-06-28')],
      progress: [],
      resultFiles: [],
    });
    expect(none.summary.examProgress).not.toHaveBeenCalled();
    expect(none.files.findAll).not.toHaveBeenCalled();

    const upcoming = make([exam(2, 2026, '2026-12-30')]);
    const r = await upcoming.svc.get(7, 2026, '2026-12-17');
    expect(r.progress).toEqual([]);
    expect(upcoming.summary.examProgress).not.toHaveBeenCalled();
    expect(upcoming.files.findAll).toHaveBeenCalledWith(7, [2]);
  });
});

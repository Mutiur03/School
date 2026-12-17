import { Injectable } from '@nestjs/common';
import { ExamResultFilesService } from '../exam-result-files/exam-result-files.service.js';
import { ClassSummaryService } from '../marksheets/pdf/class-summary.service.js';
import { ExamService } from './exam.service.js';

/** The admin exams page in one response (instead of one call per exam for progress and files). */
@Injectable()
export class ExamOverviewService {
  constructor(
    private readonly exams: ExamService,
    private readonly summary: ClassSummaryService,
    private readonly files: ExamResultFilesService,
  ) {}

  /**
   * Every exam of the school (the page lists the sessions and copies last year's), plus for the
   * exams of `year`: marks progress (only once started, `start_date <= date`) and result PDFs.
   */
  async get(schoolId: number, year: number, date: string) {
    const exams = await this.exams.findAll(schoolId);
    const ofYear = exams.filter((e) => e.exam_year === year);
    const started = ofYear.filter((e) => e.start_date <= date).map((e) => e.id);
    const [progress, resultFiles] = await Promise.all([
      started.length ? this.summary.examProgress(schoolId, started) : [],
      ofYear.length
        ? this.files.findAll(
            schoolId,
            ofYear.map((e) => e.id),
          )
        : [],
    ]);
    return { exams, progress, resultFiles };
  }
}

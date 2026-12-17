import { Matches } from 'class-validator';
import { YearQueryDto } from '../../../common/query.dto.js';

/** `?year=2026&date=YYYY-MM-DD`: the session shown, and the school's today (marks progress is only for exams that started). */
export class ExamOverviewQueryDto extends YearQueryDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  date!: string;
}

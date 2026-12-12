import { ClassNumber } from '../../../common/query.dto.js';
import { IsOptional, IsString } from 'class-validator';
import { ExamQueryDto, YearQueryDto } from '../../../common/query.dto.js';

/** ?class&year&exam */
export class ClassMarksQueryDto extends ExamQueryDto {
  @ClassNumber()
  class!: number;
}

/** ?class&year&section */
export class RosterQueryDto extends YearQueryDto {
  @ClassNumber()
  class!: number;

  @IsOptional()
  @IsString()
  section?: string;
}

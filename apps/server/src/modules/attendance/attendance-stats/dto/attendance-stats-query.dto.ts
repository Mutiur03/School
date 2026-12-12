import { ClassNumber } from '../../../../common/query.dto.js';
import { Type } from 'class-transformer';
import { IsInt, IsString, Matches, Min } from 'class-validator';

/** ?date(YYYY-MM-DD)&level&section&year */
export class AttendanceStatsQueryDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  date!: string;

  @ClassNumber()
  level!: number;

  @IsString()
  section!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  year!: number;
}

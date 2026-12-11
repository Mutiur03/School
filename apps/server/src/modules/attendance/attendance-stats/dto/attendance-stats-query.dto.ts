import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, Matches, Min } from 'class-validator';

/** ?date(YYYY-MM-DD)&level&section&year */
export class AttendanceStatsQueryDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  date!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  level!: number;

  @IsString()
  @IsNotEmpty()
  section!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  year!: number;
}

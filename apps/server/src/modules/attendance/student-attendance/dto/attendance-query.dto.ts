import { ClassNumber } from '../../../../common/query.dto.js';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

/** ?month(0–11)&year&level&section, every filter optional. */
export class AttendanceQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(11)
  month?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  year?: number;

  @IsOptional()
  @ClassNumber()
  level?: number;

  @IsOptional()
  @IsString()
  section?: string;
}

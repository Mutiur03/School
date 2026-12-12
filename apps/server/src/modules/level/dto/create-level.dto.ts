import { ClassNumber } from '../../../common/query.dto.js';
import { Type } from 'class-transformer';
import { IsInt, IsString, Max, MaxLength, Min } from 'class-validator';

/** Same rules as `levelFormSchema` in @school/shared-schemas (used by the dashboard forms). */
export class CreateLevelDto {
  @ClassNumber()
  class_name!: number;

  @IsString()
  @MaxLength(20, { message: 'Section is too long' })
  section!: string;

  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'Teacher is required' })
  teacher_id!: number;
}

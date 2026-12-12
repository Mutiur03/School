import { ClassNumber } from '../../../common/query.dto.js';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class SyllabusQueryDto {
  @IsOptional()
  @ClassNumber()
  class?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year?: number;
}

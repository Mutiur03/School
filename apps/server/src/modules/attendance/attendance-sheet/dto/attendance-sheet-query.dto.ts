import { ClassNumber } from '../../../../common/query.dto.js';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

/** ?year&month(1–12)&level&section[&inline] */
export class AttendanceSheetQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  year!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  month!: number;

  @ClassNumber()
  level!: number;

  @IsString()
  section!: string;

  /** true = render in the request, false = RabbitMQ queue + poll; omitted = server default. */
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' || value === '1' ? true : value === 'false' || value === '0' ? false : value,
  )
  @IsBoolean()
  inline?: boolean;
}

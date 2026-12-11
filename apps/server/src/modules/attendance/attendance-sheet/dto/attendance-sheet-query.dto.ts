import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from 'class-validator';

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

  @Type(() => Number)
  @IsInt()
  @Min(1)
  level!: number;

  @IsString()
  @IsNotEmpty()
  section!: string;

  /** true = render in the request, false = Bull queue + poll; omitted = server default. */
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' || value === '1' ? true : value === 'false' || value === '0' ? false : value,
  )
  @IsBoolean()
  inline?: boolean;
}

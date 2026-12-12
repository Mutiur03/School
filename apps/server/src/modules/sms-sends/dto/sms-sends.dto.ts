import { Transform, Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

/** Empty query values (`?date=`) mean "not set". */
const emptyToUndefined = ({ value }: { value: unknown }) => (value === '' ? undefined : value);

export const SMS_SEND_CATEGORIES = ['attendance', 'bulk', 'test'] as const;

export class SmsSendsQueryDto {
  /** `attendance`, `bulk`, `test` or `all` (default). */
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn([...SMS_SEND_CATEGORIES, 'all'])
  category?: string;

  /** `failed` keeps sends with at least one failed text; `all` (default) keeps every send. */
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(['failed', 'all'])
  status?: string;

  /** One day (YYYY-MM-DD, Asia/Dhaka). */
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsDateString()
  date?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

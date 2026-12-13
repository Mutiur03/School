import { Transform } from 'class-transformer';
import { IsIn, IsISO8601, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

const emptyToUndefined = ({ value }: { value: unknown }) => (value === '' ? undefined : value);

export class AppUsagePhonesQueryDto {
  /** `all` (default), `upToDate`, `updateWaiting`, `cantOpen` or `unknown`. */
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(['all', 'upToDate', 'updateWaiting', 'cantOpen', 'unknown'])
  status?: 'all' | 'upToDate' | 'updateWaiting' | 'cantOpen' | 'unknown';
}

export class AppUsageDayParamDto {
  /** A Dhaka calendar day, YYYY-MM-DD. */
  @IsISO8601({ strict: true })
  day!: string;
}

/** Narrows the page: all text on the wire, parsed by `toFilters`. */
export class AppUsageFilterQueryDto {
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(['7', '28', '90'])
  range?: '7' | '28' | '90';

  @IsOptional()
  @Transform(emptyToUndefined)
  @Matches(/^\d{1,9}$/)
  school?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(['student', 'teacher', 'admin'])
  role?: 'student' | 'teacher' | 'admin';

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(['native', 'web'])
  client?: 'native' | 'web';
}

export class AppUsageSearchQueryDto extends AppUsageFilterQueryDto {
  @IsString()
  @MaxLength(60)
  q!: string;
}

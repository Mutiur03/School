import { ACTIVITY_ACTIONS, ACTIVITY_AREAS } from '@school/shared-schemas';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

/** Empty query values (`?area=`) mean "not set". */
const emptyToUndefined = ({ value }: { value: unknown }) => (value === '' ? undefined : value);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class ActivityQueryDto {
  /** Words of the title, the detail (student, class, roll) or the person's name. */
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(100)
  search?: string;

  /** `key` of an ActivityPerson: "teacher:12", "super_admin", "public" or "unknown". */
  @IsOptional()
  @Transform(emptyToUndefined)
  @Matches(/^((admin|teacher|student|super_admin):\d{1,9}|super_admin|public|unknown)$/)
  who?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(Object.keys(ACTIVITY_AREAS))
  area?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(Object.keys(ACTIVITY_ACTIONS))
  action?: string;

  /** First and last day (YYYY-MM-DD, Asia/Dhaka), both included. */
  @IsOptional()
  @Transform(emptyToUndefined)
  @Matches(DAY)
  from?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @Matches(DAY)
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class PlatformActivityQueryDto extends ActivityQueryDto {
  @IsOptional()
  @Transform(emptyToUndefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  school?: number;
}

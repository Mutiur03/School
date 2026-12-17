import { Type } from 'class-transformer';
import { IsIn, IsOptional, Matches } from 'class-validator';

export const ATTENDANCE_WINDOWS = [7, 15, 30] as const;

/** `?days=7|15|30` (attendance chart window, default 7) and `?date=YYYY-MM-DD` (the fee summary's "today"). */
export class DashboardQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsIn(ATTENDANCE_WINDOWS, { message: 'days must be one of: 7, 15, 30' })
  days?: number;

  /** The school's "today": the client sends it so server time zone never shifts the day. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  date?: string;
}

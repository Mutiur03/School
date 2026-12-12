import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

const emptyToUndefined = ({ value }: { value: unknown }) => (value === '' ? undefined : value);

export const SMS_TOPUP_MIN = 100;
export const SMS_TOPUP_MAX = 100000;

/** A school admin asking for more texts. */
export class CreateSmsTopupDto {
  @Type(() => Number)
  @IsInt()
  @Min(SMS_TOPUP_MIN)
  @Max(SMS_TOPUP_MAX)
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class PlatformSmsTopupsQueryDto {
  /** `pending` (default), `approved`, `declined` or `all`. */
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(['pending', 'approved', 'declined', 'all'])
  status?: string;
}

/** A super admin's answer to one request. */
export class DecideSmsTopupDto {
  @IsIn(['approved', 'declined'])
  status!: 'approved' | 'declined';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

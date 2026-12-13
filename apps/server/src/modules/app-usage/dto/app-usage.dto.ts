import { Transform } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';

const emptyToUndefined = ({ value }: { value: unknown }) => (value === '' ? undefined : value);

export class AppUsagePhonesQueryDto {
  /** `all` (default), `upToDate`, `updateWaiting`, `cantOpen` or `unknown`. */
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(['all', 'upToDate', 'updateWaiting', 'cantOpen', 'unknown'])
  status?: 'all' | 'upToDate' | 'updateWaiting' | 'cantOpen' | 'unknown';
}

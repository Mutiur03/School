import { IsOptional, IsString } from 'class-validator';

/** Public list filters (strings; the service parses the year). */
export class AdmissionResultQueryDto {
  @IsOptional() @IsString() class_name?: string;
  @IsOptional() @IsString() admission_year?: string;
}

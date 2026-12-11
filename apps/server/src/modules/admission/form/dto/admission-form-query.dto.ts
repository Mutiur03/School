import { IsIn, IsOptional, IsString } from 'class-validator';

/** Admin list / export filters. Everything is a string; the service parses numbers. */
export class AdmissionFormQueryDto {
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsString() admission_year?: string;
  @IsOptional() @IsString() class?: string;
  @IsOptional() @IsString() page?: string;
  @IsOptional() @IsString() limit?: string;
  @IsOptional() @IsString() sort?: string;
  @IsOptional() @IsIn(['asc', 'desc']) order?: 'asc' | 'desc';
}

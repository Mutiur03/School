import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export const APPLICATION_SORT_KEYS = ['name', 'exam', 'year', 'mobile', 'updated'] as const;

/** Admin list query. Everything arrives as a string; multi-values are comma-separated. */
export class ListApplicationDto {
  @IsOptional()
  @Matches(/^\d{1,6}$/)
  page?: string;

  @IsOptional()
  @Matches(/^\d{1,3}$/)
  limit?: string;

  @IsOptional()
  @IsIn(APPLICATION_SORT_KEYS)
  sort?: (typeof APPLICATION_SORT_KEYS)[number];

  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';

  /** Searches the student's (Bangla) name and roll. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @Matches(/^\d{1,11}$/)
  mobile?: string;

  @IsOptional()
  @Matches(/^(SSC|JSC)(,(SSC|JSC))?$/)
  exam?: string;

  @IsOptional()
  @Matches(/^\d{4}(,\d{4}){0,49}$/)
  year?: string;

  @IsOptional()
  @Matches(/^(pending|approved)(,(pending|approved))?$/)
  status?: string;
}

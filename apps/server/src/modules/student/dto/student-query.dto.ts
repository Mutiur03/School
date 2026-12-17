import { Type } from 'class-transformer';
import { IsBooleanString, IsIn, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { YearQueryDto } from '../../../common/query.dto.js';

export const STUDENT_SORTS = [
  'name',
  'roll',
  'class',
  'section',
  'group',
  'fourth',
  'merit',
] as const;

/** Year-end result filter for the promotion page. */
export const STUDENT_RESULTS = ['Passed', 'Failed', 'Pending', 'Held', 'Changed'] as const;
export type StudentResultFilter = (typeof STUDENT_RESULTS)[number];

/**
 * `GET /students?year=`. With no other field: the whole year (or one class with `level`).
 * Any of page/limit/search/section/religion/roll/group/levels/sections/groups/fourthSubjects/sort
 * switches to the paginated `{ data, meta }` shape. Lists are comma separated.
 */
export class StudentQueryDto extends YearQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  /** Clamped to 200 by the service. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) limit?: number;
  @IsOptional() @Type(() => Number) @IsInt() level?: number;
  @IsOptional() @Type(() => Number) @IsInt() roll?: number;
  @IsOptional() @IsString() section?: string;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsString() religion?: string;
  @IsOptional() @IsString() group?: string;
  @IsOptional() @IsString() levels?: string;
  @IsOptional() @IsString() sections?: string;
  @IsOptional() @IsString() groups?: string;
  /** Subject ids, plus `none` for students without a 4th subject. */
  @IsOptional() @IsString() fourthSubjects?: string;
  @IsOptional() @IsIn(STUDENT_SORTS) sort?: (typeof STUDENT_SORTS)[number];
  @IsOptional() @IsIn(['asc', 'desc']) order?: 'asc' | 'desc';
  /** `name` limits `search` to the name (default also matches parent phones). */
  @IsOptional() @IsIn(['name']) searchBy?: 'name';
  /** `true` = leave out inactive (TC'd) students. */
  @IsOptional() @IsBooleanString() activeOnly?: string;
  /** `studying` = still at school, `left` = given a TC. */
  @IsOptional() @IsIn(['studying', 'left']) status?: 'studying' | 'left';
  /** `true` = only students on stipend. */
  @IsOptional() @IsBooleanString() stipendOnly?: string;
  /** Year-end result: Passed (incl. Graduated), Failed, Pending, Held, or Changed (by hand). */
  @IsOptional() @IsIn(STUDENT_RESULTS) result?: StudentResultFilter;
}

/** `GET /students/attendance-overview?year&level&section` */
export class AttendanceOverviewQueryDto extends YearQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() level?: number;
  @IsOptional() @IsString() section?: string;
}

/** `GET /students/:id/attendance?year&month` (month is 0-11). */
export class StudentAttendanceQueryDto extends YearQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) month?: number;
}

/** `GET /students/me?year` */
export class ProfileQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) year?: number;
}

const csv = (v?: string) => {
  const parts = v
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return parts?.length ? parts : undefined;
};

/** Query strings → the service's list filters (comma lists split, bad ids dropped). */
export const toListFilters = (q: StudentQueryDto) => ({
  levels: csv(q.levels)
    ?.map((s) => parseInt(s, 10))
    .filter(Number.isFinite),
  sections: csv(q.sections),
  groups: csv(q.groups),
  fourthSubjects: csv(q.fourthSubjects)?.filter(
    (s) => s === 'none' || Number.isFinite(parseInt(s, 10)),
  ),
  activeOnly: q.activeOnly === 'true',
  status: q.status,
  stipendOnly: q.stipendOnly === 'true',
  result: q.result,
});

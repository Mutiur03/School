import { applyDecorators } from '@nestjs/common';
import { CLASS_MAX, CLASS_MIN } from '@school/shared-schemas';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, Max, Min } from 'class-validator';

/** ?year (session year), shared by marks, marksheets and public results. */
export class YearQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  year!: number;
}

/** ?year&exam (exam = exam name) */
export class ExamQueryDto extends YearQueryDto {
  @IsString()
  @IsNotEmpty()
  exam!: string;
}

/**
 * Class number from a query string or body (-2 Play .. 12). `@Type(() => Number)`
 * would turn '' into 0 (= KG) and accept it, so a blank class becomes NaN and fails.
 */
export const ClassNumber = () =>
  applyDecorators(
    Transform(({ value }) => (value === '' ? NaN : value == null ? value : Number(value))),
    IsInt({ message: 'Invalid class' }),
    Min(CLASS_MIN, { message: 'Invalid class' }),
    Max(CLASS_MAX, { message: 'Invalid class' }),
  );

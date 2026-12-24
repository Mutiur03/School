import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseArrayPipe,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  finalResultColumnsQuerySchema,
  finalResultSortSchema,
  type FinalResultColumnChoice,
  type FinalResultSort,
} from '@school/shared-schemas';
import { Activity } from '../../common/activity/activity.decorator.js';
import { line, count, of } from '../../common/activity/targets.js';
import { values } from '../../common/activity/values.js';
import { Auth } from '../../common/auth.guard.js';
import { pdfFile } from '../../common/pdf-file.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { CurrentUser } from '../../common/current-user.decorator.js';
import type { AuthUser } from '../../common/current-user.decorator.js';
import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import { CorrectionsDto } from './dto/corrections.dto.js';
import { PassRulesDto } from './dto/pass-rules.dto.js';
import { ResultEnrollmentsDto } from './dto/result-enrollments.dto.js';
import { UpdateResultDto } from './dto/update-result.dto.js';
import { FinalResultService } from './final-result.service.js';
import { PromotionService, ranBy } from './promotion.service.js';

/** Year-end results (pass/fail + positions), final-result PDF, pass rules, and promotion. */
@Controller('promotions')
@UseGuards(Auth('admin'))
export class PromotionsController {
  constructor(
    private readonly promotion: PromotionService,
    private readonly finalResult: FinalResultService,
  ) {}

  /** Run promotion of `year` into `year + 1`. */
  @Post(':year')
  @Activity('results', 'changed', 'Ran year-end promotion', { detail: ({ params }) => params.year })
  create(
    @SchoolId() schoolId: number,
    @Param('year', ParseIntPipe) year: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.promotion.promote(schoolId, year, ranBy(user));
  }

  /** Number the failed class-6 students left without a roll by the promotion (run after importing admissions). */
  @Post(':year/retained')
  @Activity('results', 'changed', 'Kept failed students in their class', {
    detail: ({ params, result }) => line(params.year, count(result?.assigned, 'student')),
  })
  createRetained(@SchoolId() schoolId: number, @Param('year', ParseIntPipe) year: number) {
    return this.promotion.assignRetained(schoolId, year);
  }

  /** Dry run of the promotion. */
  @Get(':year/plan')
  findPlan(@SchoolId() schoolId: number, @Param('year', ParseIntPipe) year: number) {
    return this.promotion.previewPromotion(schoolId, year);
  }

  @Get(':year/results')
  findAllResults(
    @SchoolId() schoolId: number,
    @Param('year', ParseIntPipe) year: number,
    @Query('class', new ParseIntPipe({ optional: true })) classLevel?: number,
  ) {
    return this.promotion.getResults(schoolId, year, classLevel);
  }

  /**
   * `?classes=6,8` limits the sheet to those classes; omitted = every class.
   * `?columns=[{"key":"name","title":"Student"},…]` picks the columns, their order and titles;
   * omitted = the default ones (`?fails=false` then drops Fail Count, for older apps).
   * `?sort=roll` lists each class by section and roll, every section on its own sheet;
   * omitted = by rank.
   */
  @Get(':year/final-result')
  async findFinalResult(
    @SchoolId() schoolId: number,
    @Param('year', ParseIntPipe) year: number,
    @Query('classes', new ParseArrayPipe({ items: Number, separator: ',', optional: true }))
    classes?: number[],
    @Query('fails') fails?: string,
    @Query('columns', new ZodBodyPipe(finalResultColumnsQuerySchema))
    columns?: FinalResultColumnChoice[],
    @Query('sort', new ZodBodyPipe(finalResultSortSchema)) sort?: FinalResultSort,
  ) {
    const withFails = fails !== 'false';
    const buffer = await this.finalResult.generate(
      schoolId,
      year,
      classes,
      withFails,
      columns,
      sort,
    );
    const suffix =
      (classes?.length ? `_class-${classes.join('-')}` : '') + (withFails ? '' : '_no-fails');
    return pdfFile(buffer, `final-result_${year}${suffix}.pdf`, 'attachment');
  }

  /** Generate pass/fail + positions. `?classes=10` limits it to those classes; omitted = all. */
  @Post(':year/results')
  @Activity('results', 'changed', 'Generated final results', {
    detail: ({ params }) => params.year,
  })
  createResults(
    @SchoolId() schoolId: number,
    @Param('year', ParseIntPipe) year: number,
    @Query('classes', new ParseArrayPipe({ items: Number, separator: ',', optional: true }))
    classes?: number[],
  ) {
    return this.promotion.createResults(schoolId, year, { classes });
  }

  /** Withhold results until released. */
  @Post(':year/results/holds')
  @Activity('results', 'changed', 'Withheld results', {
    detail: ({ params, result }) => line(params.year, count(result?.held, 'student')),
    values: values.results,
  })
  createHolds(
    @SchoolId() schoolId: number,
    @Param('year', ParseIntPipe) year: number,
    @Body() dto: ResultEnrollmentsDto,
  ) {
    return this.promotion.holdResults(schoolId, year, dto.enrollment_ids);
  }

  /** Release held results as a new batch; they rank after everyone already released. */
  @Post(':year/results/releases')
  @Activity('results', 'changed', 'Released results', {
    detail: ({ params, body }) => line(params.year, count(body.enrollment_ids?.length, 'student')),
    values: values.results,
  })
  createReleases(
    @SchoolId() schoolId: number,
    @Param('year', ParseIntPipe) year: number,
    @Body() dto: ResultEnrollmentsDto,
  ) {
    return this.promotion.releaseResults(schoolId, year, dto.enrollment_ids);
  }

  /** Where a status change would put the student next year (for the confirm dialog); nothing is written. */
  @Get(':year/results/:enrollmentId/placement')
  findPlacement(
    @SchoolId() schoolId: number,
    @Param('year', ParseIntPipe) year: number,
    @Param('enrollmentId', ParseIntPipe) enrollmentId: number,
    @Query() dto: UpdateResultDto,
  ) {
    return this.promotion.previewPlacement(schoolId, year, enrollmentId, dto.status);
  }

  /** Manual override; moves the student next year if already promoted. 404 when not in this school + year. */
  @Patch(':year/results/:enrollmentId')
  @Activity('results', 'changed', 'Set a result by hand', {
    target: of.result,
    values: values.results,
  })
  updateResult(
    @SchoolId() schoolId: number,
    @Param('year', ParseIntPipe) year: number,
    @Param('enrollmentId', ParseIntPipe) enrollmentId: number,
    @Body() dto: UpdateResultDto,
  ) {
    return this.promotion.updateResult(schoolId, year, enrollmentId, dto.status);
  }

  /** "Reset to normal": drop manual pass/fail, hold and late release; the student moves if already promoted. */
  @Delete(':year/results/:enrollmentId/override')
  @Activity('results', 'changed', 'Removed a result set by hand', {
    target: of.result,
    values: values.results,
  })
  removeOverride(
    @SchoolId() schoolId: number,
    @Param('year', ParseIntPipe) year: number,
    @Param('enrollmentId', ParseIntPipe) enrollmentId: number,
  ) {
    return this.promotion.resetResult(schoolId, year, enrollmentId);
  }

  /** What each correction would change (dry run for the "Correct mistakes" dialog). */
  @Get(':year/corrections/plan')
  findCorrectionsPlan(@SchoolId() schoolId: number, @Param('year', ParseIntPipe) year: number) {
    return this.promotion.previewCorrections(schoolId, year);
  }

  /** Apply the chosen corrections (reset promotion, undo graduation, clear manual, reset batches). */
  @Post(':year/corrections')
  @Activity('results', 'changed', 'Corrected the year-end run', {
    detail: ({ params }) => params.year,
  })
  createCorrections(
    @SchoolId() schoolId: number,
    @Param('year', ParseIntPipe) year: number,
    @Body() dto: CorrectionsDto,
  ) {
    return this.promotion.applyCorrections(schoolId, year, dto);
  }

  @Get(':year/stats')
  findStats(@SchoolId() schoolId: number, @Param('year', ParseIntPipe) year: number) {
    return this.promotion.getStats(schoolId, year);
  }

  @Get(':year/pass-rules')
  findPassRules(@SchoolId() schoolId: number, @Param('year', ParseIntPipe) year: number) {
    return this.promotion.getPassRules(schoolId, year);
  }

  @Put(':year/pass-rules')
  @Activity('results', 'changed', 'Changed the pass rules', { detail: ({ params }) => params.year })
  updatePassRules(
    @SchoolId() schoolId: number,
    @Param('year', ParseIntPipe) year: number,
    @Body() dto: PassRulesDto,
  ) {
    return this.promotion.savePassRules(schoolId, year, dto.rules);
  }
}

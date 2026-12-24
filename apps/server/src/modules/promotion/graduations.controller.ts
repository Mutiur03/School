import { Controller, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { Activity } from '../../common/activity/activity.decorator.js';
import { line, count } from '../../common/activity/targets.js';
import { Auth } from '../../common/auth.guard.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { CurrentUser } from '../../common/current-user.decorator.js';
import type { AuthUser } from '../../common/current-user.decorator.js';
import { PromotionService, ranBy } from './promotion.service.js';

/** Class 10 graduation for a session year. */
@Controller('graduations')
@UseGuards(Auth('admin'))
export class GraduationsController {
  constructor(private readonly promotion: PromotionService) {}

  @Post(':year')
  @Activity('results', 'changed', 'Ran the graduation', { detail: ({ params }) => params.year })
  create(
    @SchoolId() schoolId: number,
    @Param('year', ParseIntPipe) year: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.promotion.graduate(schoolId, year, ranBy(user));
  }

  /** Puts the class-10 students still Failed into next year's class 10 (the "Retain" button). */
  @Post(':year/retained')
  @Activity('results', 'changed', 'Kept failed students in their class', {
    detail: ({ params, result }) => line(params.year, count(result?.retained, 'student')),
  })
  createRetained(@SchoolId() schoolId: number, @Param('year', ParseIntPipe) year: number) {
    return this.promotion.retainFailed(schoolId, year);
  }

  /** Dry run of the graduation. */
  @Get(':year/plan')
  findPlan(@SchoolId() schoolId: number, @Param('year', ParseIntPipe) year: number) {
    return this.promotion.previewGraduation(schoolId, year);
  }
}

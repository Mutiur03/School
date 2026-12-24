import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { visitorPingSchema, type VisitorPing } from '@school/shared-schemas';
import { NoActivity } from '../../common/activity/activity.decorator.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { Limit } from '../../common/throttle.js';
import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import { VisitorPingsService } from './visitor-pings.service.js';

/** Public site visitor count for Grafana. No login, no cookie; nothing about the visitor is kept. */
@Controller('visitor-pings')
export class VisitorPingsController {
  constructor(private readonly pings: VisitorPingsService) {}

  @Post()
  @NoActivity('site statistics')
  @HttpCode(200)
  @Limit('visitorPing')
  create(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(visitorPingSchema)) body: VisitorPing,
  ) {
    return this.pings.create(schoolId, body.id);
  }
}

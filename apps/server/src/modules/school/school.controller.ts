import { Body, Controller, Get, NotFoundException, Patch, UseGuards } from '@nestjs/common';
import { schoolSettingsSchema, type SchoolSettingsInput } from '@school/shared-schemas';
import { BillingService } from '@/modules/billing/billing.service.js';
import { Activity } from '../../common/activity/activity.decorator.js';
import { Auth } from '../../common/auth.guard.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import { SchoolService } from './school.service.js';

/** The current tenant's school (resolved from the host by the tenant middleware). */
@Controller('school')
export class SchoolController {
  /** Public profile + branding; no auth. */
  @Get()
  async findOne(@SchoolId() schoolId: number) {
    const info = await SchoolService.getSchoolInfo(schoolId);
    if (!info) throw new NotFoundException('School not found');
    return info;
  }

  /** The school's own settings (weekly off days). Admins only; the rest of the profile is platform-managed. */
  @Patch()
  @Activity('settings', 'changed', 'Changed the school settings')
  @UseGuards(Auth('admin'))
  update(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(schoolSettingsSchema)) dto: SchoolSettingsInput,
  ) {
    return SchoolService.updateSettings(schoolId, dto);
  }

  /** Readable while the subscription is locked (subscription-access.middleware.ts). */
  @Get('subscription-access')
  @UseGuards(Auth('admin', 'teacher', 'student'))
  subscriptionAccess(@SchoolId() schoolId: number) {
    return BillingService.getAccessForSchool(schoolId);
  }

  /** Readable while the subscription is locked. */
  @Get('billing')
  @UseGuards(Auth('admin'))
  billing(@SchoolId() schoolId: number) {
    return BillingService.getForSchool(schoolId);
  }
}

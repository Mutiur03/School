import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Auth } from '../../common/auth.guard.js';
import { CurrentUser } from '../../common/current-user.decorator.js';
import type { AuthUser } from '../../common/current-user.decorator.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { PreTenant } from '../../common/tenant-context.decorators.js';
import { smsSenderOf } from '../sms-sends/sms-sender.js';
import {
  CreateSmsTopupDto,
  DecideSmsTopupDto,
  PlatformSmsTopupsQueryDto,
} from './dto/sms-topups.dto.js';
import { SmsTopupsService } from './sms-topups.service.js';

/** A school admin's requests for more texts. */
@Controller('sms/topup-requests')
@UseGuards(Auth('admin'))
export class SmsTopupsController {
  constructor(private readonly topups: SmsTopupsService) {}

  @Get()
  findAll(@SchoolId() schoolId: number) {
    return this.topups.findAll(schoolId);
  }

  @Post()
  create(
    @SchoolId() schoolId: number,
    @Body() dto: CreateSmsTopupDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.topups.create(schoolId, dto, smsSenderOf(user));
  }
}

/** Super admin: every school's requests for more texts, approve or decline. Pre-tenant. */
@Controller('platform/sms/topup-requests')
@PreTenant()
@UseGuards(Auth('super_admin'))
export class PlatformSmsTopupsController {
  constructor(private readonly topups: SmsTopupsService) {}

  @Get()
  findAll(@Query() q: PlatformSmsTopupsQueryDto) {
    return this.topups.findAllPlatform(q.status ?? 'pending');
  }

  @Patch(':id')
  decide(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: DecideSmsTopupDto,
    @CurrentUser() user: AuthUser,
  ) {
    const superAdminId = typeof (user as { id?: unknown })?.id === 'number' ? user.id : null;
    return this.topups.decide(id, superAdminId as number | null, dto);
  }
}

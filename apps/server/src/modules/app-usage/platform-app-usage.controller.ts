import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Auth } from '../../common/auth.guard.js';
import { PreTenant } from '../../common/tenant-context.decorators.js';
import { AppUsageService } from './app-usage.service.js';
import { AppUsagePhonesQueryDto } from './dto/app-usage.dto.js';

/** Super admin: how many people use the app, who installed it and which version they are on. */
@Controller('platform/app-usage')
@PreTenant()
@UseGuards(Auth('super_admin'))
export class PlatformAppUsageController {
  constructor(private readonly usage: AppUsageService) {}

  @Get()
  summary() {
    return this.usage.summary();
  }

  @Get('phones')
  phones(@Query() q: AppUsagePhonesQueryDto) {
    return this.usage.phones(q.status ?? 'all');
  }
}

import {
  Controller,
  Delete,
  Get,
  Param,
  ParseEnumPipe,
  ParseIntPipe,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Activity } from '../../common/activity/activity.decorator.js';
import { Auth } from '../../common/auth.guard.js';
import { PreTenant } from '../../common/tenant-context.decorators.js';
import { AppUsageService, toFilters } from './app-usage.service.js';
import {
  AppUsageDayParamDto,
  AppUsageFilterQueryDto,
  AppUsagePhonesQueryDto,
  AppUsageSearchQueryDto,
} from './dto/app-usage.dto.js';

enum UserRole {
  student = 'student',
  teacher = 'teacher',
  admin = 'admin',
}

/** Super admin: how many people use the app, who installed it and which version they are on. */
@Controller('platform/app-usage')
@PreTenant()
@UseGuards(Auth('super_admin'))
export class PlatformAppUsageController {
  constructor(private readonly usage: AppUsageService) {}

  @Get()
  summary(@Query() q: AppUsageFilterQueryDto) {
    return this.usage.summary(toFilters(q));
  }

  @Get('search')
  search(@Query() q: AppUsageSearchQueryDto) {
    return this.usage.search(q.q, toFilters(q));
  }

  @Get('export')
  exportRows(@Query() q: AppUsageFilterQueryDto) {
    return this.usage.exportRows(toFilters(q));
  }

  @Get('phones')
  phones(@Query() q: AppUsagePhonesQueryDto) {
    return this.usage.phones(q.status ?? 'all');
  }

  @Get('days/:day')
  usersOn(@Param() p: AppUsageDayParamDto, @Query() q: AppUsageFilterQueryDto) {
    return this.usage.usersOn(p.day, toFilters(q));
  }

  @Get('users/:role/:id')
  userDetail(
    @Param('role', new ParseEnumPipe(UserRole)) role: UserRole,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.usage.userDetail(role, id);
  }

  @Delete('users/:role/:id/sessions/:familyId')
  @Activity('sign_in', 'changed', 'Signed out a device', {
    detail: ({ params }) => `${params.role} no. ${params.id}`,
  })
  signOut(
    @Param('role', new ParseEnumPipe(UserRole)) role: UserRole,
    @Param('id', ParseIntPipe) id: number,
    @Param('familyId', ParseUUIDPipe) familyId: string,
  ) {
    return this.usage.signOut(role, id, familyId);
  }
}

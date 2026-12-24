import { Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { NoActivity } from '../../common/activity/activity.decorator.js';
import { Auth } from '../../common/auth.guard.js';
import { CurrentUser } from '../../common/current-user.decorator.js';
import type { AuthUser } from '../../common/current-user.decorator.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { NotificationsService } from './notifications.service.js';

/** In-app notifications for the caller (admin and teacher). Live updates come over the /api/live socket. */
@Controller('notifications')
@UseGuards(Auth('admin', 'teacher'))
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  findAll(@SchoolId() schoolId: number, @CurrentUser() user: AuthUser) {
    return this.notifications.snapshot(schoolId, user);
  }

  /** Mark all as read (the list was opened). */
  @Patch()
  @NoActivity('reading, not a change')
  async markAllRead(@SchoolId() schoolId: number, @CurrentUser() user: AuthUser) {
    return { updated: await this.notifications.markAllRead(schoolId, user) };
  }
}

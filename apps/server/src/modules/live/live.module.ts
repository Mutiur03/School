import { Module } from '@nestjs/common';
import { MarksheetsModule } from '../marksheets/marksheets.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { LiveChangesService } from './live-changes.service.js';
import { LiveGateway } from './live.gateway.js';

/** The live socket (`/api/live`): table changes, marksheet progress and notifications. API process only. */
@Module({
  imports: [MarksheetsModule, NotificationsModule],
  providers: [LiveChangesService, LiveGateway],
})
export class LiveModule {}

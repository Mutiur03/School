import { Module } from '@nestjs/common';
import { ActivityController } from './activity.controller.js';
import { ActivityInterceptor } from './activity.interceptor.js';
import { ActivityPurgeService } from './activity-purge.service.js';
import { ActivityRecorder } from './activity.recorder.js';
import { ActivityService } from './activity.service.js';
import { PlatformActivityController } from './platform-activity.controller.js';

/** `bootstrap.ts` installs the interceptor globally; every `@Activity()` handler goes through it. */
@Module({
  controllers: [ActivityController, PlatformActivityController],
  providers: [ActivityService, ActivityRecorder, ActivityInterceptor, ActivityPurgeService],
})
export class ActivityModule {}

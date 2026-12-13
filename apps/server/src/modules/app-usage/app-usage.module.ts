import { Module } from '@nestjs/common';
import { AppUsageService } from './app-usage.service.js';
import { AppVersionSource } from './app-versions.js';
import { PlatformAppUsageController } from './platform-app-usage.controller.js';

@Module({
  controllers: [PlatformAppUsageController],
  // A factory: the source's constructor takes plain defaults, not injectable tokens.
  providers: [
    AppUsageService,
    { provide: AppVersionSource, useFactory: () => new AppVersionSource() },
  ],
})
export class AppUsageModule {}

import { Module } from '@nestjs/common';
import { PlatformSmsTopupsController, SmsTopupsController } from './sms-topups.controller.js';
import { SmsTopupsService } from './sms-topups.service.js';

@Module({
  controllers: [SmsTopupsController, PlatformSmsTopupsController],
  providers: [SmsTopupsService],
})
export class SmsTopupsModule {}

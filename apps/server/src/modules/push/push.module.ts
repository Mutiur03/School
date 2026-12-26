import { Module } from '@nestjs/common';
import { FcmClient } from './fcm.client.js';
import { NoticePushService } from './notice-push.service.js';
import { PushController } from './push.controller.js';
import { PushService } from './push.service.js';

/** Push notifications on the Android app: the API keeps the phones, the worker process sends. */
@Module({
  controllers: [PushController],
  providers: [FcmClient, PushService, NoticePushService],
  exports: [PushService, NoticePushService],
})
export class PushModule {}

import { Module } from '@nestjs/common';
import { AbsencePushService } from './absence-push.service.js';
import { FcmClient } from './fcm.client.js';
import { NoticePushService } from './notice-push.service.js';
import { PushController } from './push.controller.js';
import { PushService } from './push.service.js';
import { ResultPushService } from './result-push.service.js';

/** Push notifications on the Android app: the API keeps the phones, the worker process sends. */
@Module({
  controllers: [PushController],
  providers: [FcmClient, PushService, NoticePushService, ResultPushService, AbsencePushService],
  exports: [PushService, NoticePushService, ResultPushService, AbsencePushService],
})
export class PushModule {}

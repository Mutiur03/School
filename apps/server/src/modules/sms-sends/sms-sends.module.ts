import { Module } from '@nestjs/common';
import { SmsSendsController } from './sms-sends.controller.js';
import { SmsSendsService } from './sms-sends.service.js';

@Module({ controllers: [SmsSendsController], providers: [SmsSendsService] })
export class SmsSendsModule {}

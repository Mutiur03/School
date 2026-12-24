import { Module } from '@nestjs/common';
import { VisitorPingsController } from './visitor-pings.controller.js';
import { VisitorPingsService } from './visitor-pings.service.js';

@Module({ controllers: [VisitorPingsController], providers: [VisitorPingsService] })
export class VisitorPingsModule {}

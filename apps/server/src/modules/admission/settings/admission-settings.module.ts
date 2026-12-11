import { Module } from '@nestjs/common';
import { AdmissionSettingsController } from './admission-settings.controller.js';
import { AdmissionSettingsService } from './admission-settings.service.js';

@Module({ controllers: [AdmissionSettingsController], providers: [AdmissionSettingsService] })
export class AdmissionSettingsModule {}

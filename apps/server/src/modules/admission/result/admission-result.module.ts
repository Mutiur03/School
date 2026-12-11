import { Module } from '@nestjs/common';
import { AdmissionResultController } from './admission-result.controller.js';
import { AdmissionResultService } from './admission-result.service.js';

@Module({ controllers: [AdmissionResultController], providers: [AdmissionResultService] })
export class AdmissionResultModule {}

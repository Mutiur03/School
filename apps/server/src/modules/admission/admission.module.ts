import { Module } from '@nestjs/common';
import { AdmissionFormModule } from './form/admission-form.module.js';
import { AdmissionResultModule } from './result/admission-result.module.js';
import { AdmissionSettingsModule } from './settings/admission-settings.module.js';

@Module({ imports: [AdmissionSettingsModule, AdmissionFormModule, AdmissionResultModule] })
export class AdmissionModule {}

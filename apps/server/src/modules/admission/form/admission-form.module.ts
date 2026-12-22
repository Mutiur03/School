import { Module } from '@nestjs/common';
import { PhotoKeysService } from '../../../common/photo-keys.service.js';
import { AdmissionFormController } from './admission-form.controller.js';
import { AdmissionFormPdfService } from './admission-form-pdf.service.js';
import { AdmissionFormService } from './admission-form.service.js';

@Module({
  controllers: [AdmissionFormController],
  providers: [AdmissionFormService, AdmissionFormPdfService, PhotoKeysService],
})
export class AdmissionFormModule {}

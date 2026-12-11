import { Module } from '@nestjs/common';
import { AdmissionFormController } from './admission-form.controller.js';
import { AdmissionFormPdfService } from './admission-form-pdf.service.js';
import { AdmissionFormService } from './admission-form.service.js';

@Module({
  controllers: [AdmissionFormController],
  providers: [AdmissionFormService, AdmissionFormPdfService],
})
export class AdmissionFormModule {}

import { Module } from '@nestjs/common';
import { CertificateApplicationAdminController } from './certificate-application-admin.controller.js';
import { CertificateApplicationController } from './certificate-application.controller.js';
import { CertificateApplicationPdfService } from './certificate-application-pdf.service.js';
import { CertificateApplicationService } from './certificate-application.service.js';

@Module({
  controllers: [CertificateApplicationController, CertificateApplicationAdminController],
  providers: [CertificateApplicationService, CertificateApplicationPdfService],
})
export class CertificateApplicationModule {}

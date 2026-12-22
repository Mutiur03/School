import { Module } from '@nestjs/common';
import { PhotoKeysService } from '../../common/photo-keys.service.js';
import { SchoolClassesModule } from '../school-classes/school-classes.module.js';
import { REGISTRATION_PROGRAMS } from './programs/registration-program.js';
import {
  ALL_REGISTRATION_PROGRAMS,
  ProgramPipe,
  RegistrationProgramRegistry,
} from './programs/registration-program.registry.js';
import { RegistrationExportService } from './registration-export.service.js';
import { RegistrationPdfService } from './registration-pdf.service.js';
import { RegistrationSettingsController } from './registration-settings.controller.js';
import { RegistrationSettingsService } from './registration-settings.service.js';
import { RegistrationController } from './registration.controller.js';
import { RegistrationService } from './registration.service.js';

@Module({
  imports: [SchoolClassesModule],
  controllers: [RegistrationController, RegistrationSettingsController],
  providers: [
    { provide: REGISTRATION_PROGRAMS, useValue: ALL_REGISTRATION_PROGRAMS },
    RegistrationProgramRegistry,
    ProgramPipe,
    RegistrationService,
    PhotoKeysService,
    RegistrationPdfService,
    RegistrationExportService,
    RegistrationSettingsService,
  ],
})
export class RegistrationModule {}

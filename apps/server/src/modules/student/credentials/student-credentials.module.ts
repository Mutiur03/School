import { Module } from '@nestjs/common';
import { StudentCredentialsController } from './student-credentials.controller.js';
import { StudentCredentialsService } from './student-credentials.service.js';

@Module({
  controllers: [StudentCredentialsController],
  providers: [StudentCredentialsService],
  exports: [StudentCredentialsService],
})
export class StudentCredentialsModule {}

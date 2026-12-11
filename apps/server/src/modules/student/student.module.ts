import { Module } from '@nestjs/common';
import { StudentCoreModule } from './core/student-core.module.js';
import { StudentCredentialsModule } from './credentials/student-credentials.module.js';
import { StudentImportModule } from './import/student-import.module.js';
import { StudentTestimonialModule } from './testimonial/student-testimonial.module.js';

const children = [
  StudentCoreModule,
  StudentImportModule,
  StudentCredentialsModule,
  StudentTestimonialModule,
];

/** Parent of the student sub-domains. Other modules import this and inject `StudentService` etc. */
@Module({ imports: children, exports: children })
export class StudentModule {}

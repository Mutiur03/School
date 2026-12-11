import { Module } from '@nestjs/common';
import { StudentTestimonialController } from './student-testimonial.controller.js';
import { StudentTestimonialService } from './student-testimonial.service.js';

@Module({
  controllers: [StudentTestimonialController],
  providers: [StudentTestimonialService],
  exports: [StudentTestimonialService],
})
export class StudentTestimonialModule {}

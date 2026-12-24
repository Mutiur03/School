import { Controller, HttpCode, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { Activity } from '../../../common/activity/activity.decorator.js';
import { of } from '../../../common/activity/targets.js';
import { Auth } from '../../../common/auth.guard.js';
import { pdfFile } from '../../../common/pdf-file.js';
import { SchoolId } from '../../../common/school-id.decorator.js';
import { StudentTestimonialService } from './student-testimonial.service.js';

@Controller('students')
export class StudentTestimonialController {
  constructor(private readonly testimonials: StudentTestimonialService) {}

  /** Admin: issues a testimonial certificate PDF. */
  @Post(':id/testimonials')
  @Activity('certificates', 'added', 'Made a testimonial', { target: of.student })
  @HttpCode(200)
  @UseGuards(Auth('admin'))
  async create(@SchoolId() schoolId: number, @Param('id', ParseIntPipe) id: number) {
    const { pdfBuffer, studentName } = await this.testimonials.generate(schoolId, id);
    return pdfFile(pdfBuffer, `Certificate_${studentName.replace(/\s+/g, '_')}.pdf`, 'attachment');
  }
}

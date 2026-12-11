import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  examTypeSchema,
  schoolExamTypesSchema,
  type ExamTypeSchemaData,
} from '@school/shared-schemas';
import { Auth } from '../../common/auth.guard.js';
import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import { ExamTypeService } from './exam-type.service.js';
import { PreTenant } from '../../common/tenant-context.decorators.js';

/** Super-admin exam-type catalog. Pre-tenant (`/api/platform/*`): the school is always a path id. */
@Controller('platform')
@PreTenant()
@UseGuards(Auth('super_admin'))
export class PlatformExamTypesController {
  constructor(private readonly examTypes: ExamTypeService) {}

  @Get('exam-types')
  findAll() {
    return this.examTypes.findAll();
  }

  @Post('exam-types')
  create(@Body(new ZodBodyPipe(examTypeSchema)) dto: ExamTypeSchemaData) {
    return this.examTypes.create(dto);
  }

  @Put('exam-types/:id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodBodyPipe(examTypeSchema)) dto: ExamTypeSchemaData,
  ) {
    return this.examTypes.update(id, dto);
  }

  @Delete('exam-types/:id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.examTypes.remove(id);
  }

  @Put('schools/:id/exam-types')
  setSchoolTypes(
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodBodyPipe(schoolExamTypesSchema)) dto: { exam_type_ids: number[] },
  ) {
    return this.examTypes.setSchoolTypes(id, dto.exam_type_ids);
  }
}

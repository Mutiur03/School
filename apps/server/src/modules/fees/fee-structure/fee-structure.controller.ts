import { Body, Controller, Get, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Activity } from '../../../common/activity/activity.decorator.js';
import { line, classText } from '../../../common/activity/targets.js';
import { values } from '../../../common/activity/values.js';
import { Auth } from '../../../common/auth.guard.js';
import { SchoolId } from '../../../common/school-id.decorator.js';
import { CopyStructureDto, SetStructureDto, StructureQueryDto } from './dto/fee-structure.dto.js';
import { FeeStructureService } from './fee-structure.service.js';

@Controller('fee-structures')
@UseGuards(Auth('admin'))
export class FeeStructureController {
  constructor(private readonly structures: FeeStructureService) {}

  @Get()
  findAll(@SchoolId() schoolId: number, @Query() q: StructureQueryDto) {
    return this.structures.findAll(schoolId, q);
  }

  @Put()
  @Activity('fees', 'changed', 'Changed the fee structure', {
    detail: ({ body }) => line(classText(body.class), body.year),
    values: values.feeStructure,
  })
  update(@SchoolId() schoolId: number, @Body() dto: SetStructureDto) {
    return this.structures.update(schoolId, dto);
  }

  @Post()
  @Activity('fees', 'added', 'Copied the fee structure', {
    detail: ({ body }) => `${body.from_year} to ${body.to_year}`,
  })
  create(@SchoolId() schoolId: number, @Body() dto: CopyStructureDto) {
    return this.structures.create(schoolId, dto);
  }
}

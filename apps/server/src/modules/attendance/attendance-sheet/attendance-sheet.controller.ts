import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Auth } from '../../../common/auth.guard.js';
import { pdfFile } from '../../../common/pdf-file.js';
import { SchoolId } from '../../../common/school-id.decorator.js';
import { AttendanceSheetService } from './attendance-sheet.service.js';
import { AttendanceSheetQueryDto } from './dto/attendance-sheet-query.dto.js';

/** Monthly attendance sheet PDF of one class and section. */
@Controller('attendance/sheets')
@UseGuards(Auth('admin', 'teacher'))
export class AttendanceSheetController {
  constructor(private readonly sheets: AttendanceSheetService) {}

  @Get()
  async findOne(@SchoolId() schoolId: number, @Query() q: AttendanceSheetQueryDto) {
    const { buffer, filename } = await this.sheets.serve(
      schoolId,
      q.year,
      q.month,
      q.level,
      q.section.trim(),
      { inline: q.inline },
    );
    return pdfFile(buffer, filename);
  }
}
